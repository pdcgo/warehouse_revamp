import type { ReactNode } from "react";
import { Badge, Box, Card, HStack, Separator, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { MarketplaceBadge } from "../../../../components/badges/MarketplaceBadge";
import { CopyText } from "../../../../components/chrome/CopyText";
import { ShipmentChannelSelect } from "../../../../components/pickers/ShipmentChannelSelect";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { formatUnixDateTime } from "../../../../lib/datetime";
import { formatRupiah } from "../../../../lib/money";
import type { ShopeeOrderRead, ShopeeOrderTracking } from "../../../shopee/types";
import { useSystemMarks } from "../queries";
import { SystemMark } from "./SystemMark";

// THE ORDER AS SHOPEE SHOWED IT — one card: its number, dates, buyer, address, money, and the courier with the
// channel the extension mapped it to (the-app-converts-the-courier-to-a-channel-id). A field the page did not show is
// SAID ("Not on the page"), never a blank and never a blocker: a draft may miss things
// (drafts-exist-only-for-the-third-party-app). The lines are the next card (ProductListExternal). Beside the number,
// the order's mark in our system — its status, Draf, or nothing (the-panel-marks-what-is-already-in-our-system).
// Under the courier, the parcel's TRACKING (*OrderInfo carries the parcel's tracking*): per package "Resi" and its
// number to copy, the newest tracking line and its time, muted — nothing before the order ships, never a missing mark.
// The first package's number is also what Kirim / Perbarui Draf send as the draft's resi (shopee/draftPush.ts `resiOf`,
// *The draft carries the resi after all*); the row and its copy button stay.
// A TIKTOK SHOP ORDER is the same card (the-panel-also-reads-tiktok-shop, step 2 — #308): `marketplace` TikTok names it
// (the title, the badge, the courier's label) and, with no Kirim yet (step 3), it carries no channel picker; what TikTok
// masks (the buyer's nickname, the recipient, the phone, the street, the kecamatan and the desa — on every order) is said
// missing, as a masked Shopee value is.

/** One label and its value — or the missing mark when the page did not show it. */
function Fact({ label, field, value }: { label: string; field: string; value: ReactNode | undefined }) {
  const { t } = useTranslation();
  const missing = value === undefined || value === "";

  return (
    <HStack align="start" gap="3" data-testid={`swx-order-${field}`}>
      <Text fontSize="sm" color="fg.muted" w="7.5rem" flexShrink={0}>
        {label}
      </Text>
      <Box flex="1" minW="0" fontSize="sm">
        {missing ? (
          <Text color="fg.muted" fontStyle="italic" data-testid={`swx-missing-${field}`}>
            {t("swx:panel.order.missing")}
          </Text>
        ) : (
          value
        )}
      </Box>
    </HStack>
  );
}

/** One package's tracking, under the courier: "Resi" and its number (a copy button, as the order number), then the
 *  newest tracking line and its time in the panel's date format, muted. */
function Tracking({ n, parcel }: { n: number; parcel: ShopeeOrderTracking }) {
  const { t } = useTranslation();

  return (
    <HStack align="start" gap="3" data-testid={`swx-tracking-${n}`}>
      <Text fontSize="sm" color="fg.muted" w="7.5rem" flexShrink={0}>
        {t("swx:panel.order.resi")}
      </Text>
      <Stack flex="1" minW="0" gap="0.5">
        <Box>
          <CopyText value={parcel.number} mono testId={`swx-tracking-${n}-number`} />
        </Box>
        {parcel.latest !== undefined && (
          <>
            <Text fontSize="xs" color="fg.muted" data-testid={`swx-tracking-${n}-latest`}>
              {parcel.latest}
            </Text>
            {parcel.latestAt !== undefined && (
              <Text fontSize="xs" color="fg.muted" data-testid={`swx-tracking-${n}-at`}>
                {formatUnixDateTime(BigInt(parcel.latestAt))}
              </Text>
            )}
          </>
        )}
      </Stack>
    </HStack>
  );
}

const text = (value: string | undefined) => (value?.trim() ? value.trim() : undefined);

function addressLines(read: ShopeeOrderRead): string[] {
  const a = read.address;

  if (!a) {
    return [];
  }

  const place = [a.desa, a.kecamatan, a.kabupaten].map(text).filter(Boolean).join(", ");
  const region = [a.provinsi, a.kodePos].map(text).filter(Boolean).join(" ");

  return [text(a.line), place, region].filter((line): line is string => !!line);
}

export function OrderCard({
  read,
  marketplace = Marketplace.SHOPEE,
  channelId,
  matched,
  onChannel,
  disabled,
}: {
  read: ShopeeOrderRead;
  /** Whose order it is — Shopee's (the default) or TikTok Shop's (the-panel-also-reads-tiktok-shop: the same card, its
   *  badge and its words naming the marketplace). */
  marketplace?: Marketplace.SHOPEE | Marketplace.TIKTOK;
  /** The channel the draft will carry — the person's pick, else the match. With `onChannel` only. */
  channelId?: bigint;
  /** What the courier text matched on its own (0n = not matched). */
  matched?: bigint;
  /** The channel picker is Kirim's: without it (a TikTok order — its Kirim is step 3) the card shows none. */
  onChannel?: (channelId: bigint) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const tiktok = marketplace === Marketplace.TIKTOK;
  const address = addressLines(read);
  const courier = text(read.courier);
  const marks = useSystemMarks([read.orderSn]);

  return (
    <Card.Root variant="outline" w="full" data-testid="swx-order-card" data-marketplace={tiktok ? "tiktok" : "shopee"}>
      <Card.Header>
        <HStack justify="space-between" gap="2">
          <Card.Title>{tiktok ? t("swx:panel.tiktok.order.title") : t("swx:panel.order.title")}</Card.Title>
          <MarketplaceBadge marketplace={marketplace} />
        </HStack>
        <HStack gap="2" minW="0">
          <Text fontSize="sm" color="fg.muted" flexShrink={0}>
            {t("swx:panel.order.number")}
          </Text>
          <CopyText value={read.orderSn} mono testId="swx-order-number" />
          {/* Where this order stands in our system (the-panel-marks-what-is-already-in-our-system) — Kirim re-reads it. */}
          <Box ms="auto" flexShrink={0}>
            <SystemMark orderSn={read.orderSn} mark={read.orderSn !== "" ? marks.data?.[read.orderSn] : undefined} />
          </Box>
        </HStack>
        <Separator mt="card" />
      </Card.Header>

      <Card.Body>
        <Stack gap="2.5">
          <Fact
            label={t("swx:panel.order.ordered")}
            field="ordered"
            value={read.orderedAt ? formatUnixDateTime(BigInt(read.orderedAt)) : undefined}
          />
          <Fact
            label={t("swx:panel.order.shipBy")}
            field="ship-by"
            value={read.shipBy ? formatUnixDateTime(BigInt(read.shipBy)) : undefined}
          />

          <Separator />

          <Fact label={t("swx:panel.order.username")} field="username" value={text(read.buyerUsername)} />
          <Fact label={t("swx:panel.order.customer")} field="customer" value={text(read.customerName)} />
          <Fact label={t("swx:panel.order.phone")} field="phone" value={text(read.customerPhone)} />
          <Fact
            label={t("swx:panel.order.address")}
            field="address"
            value={
              address.length > 0 ? (
                <Stack gap="0">
                  {/* Shopee masks the street on some orders: the region parts stay, the street is said missing. */}
                  {text(read.address?.line) === undefined && (
                    <Text color="fg.muted" fontStyle="italic" data-testid="swx-missing-address-line">
                      {t("swx:panel.order.streetMissing")}
                    </Text>
                  )}
                  {address.map((line) => (
                    <Text key={line}>{line}</Text>
                  ))}
                </Stack>
              ) : undefined
            }
          />

          <Separator />

          <Fact
            label={t("swx:panel.order.total")}
            field="total"
            value={
              read.platformTotal !== undefined ? (
                <Text fontWeight="bold">{formatRupiah(read.platformTotal)}</Text>
              ) : undefined
            }
          />
          <Fact label={tiktok ? t("swx:panel.tiktok.order.courier") : t("swx:panel.order.courier")} field="courier" value={courier} />
          {(read.tracking ?? []).map((parcel, n) => (
            <Tracking key={`${n}-${parcel.number}`} n={n} parcel={parcel} />
          ))}

          {/* THE CHANNEL the draft carries: the extension's match, which the person may change — "Not matched" when
              Shopee's courier names none of ours, and the person may pick one (or leave it: 0 = no channel). Kirim's,
              so only where the card sends (no `onChannel` → none: a TikTok order until its Kirim, step 3). */}
          {onChannel !== undefined && (
            <Stack gap="1.5" data-testid="swx-order-channel">
              <HStack gap="2">
                <Text fontSize="sm" color="fg.muted">
                  {t("swx:panel.order.channel")}
                </Text>
                {matched === 0n && (
                  <Badge colorPalette="warning" size="sm" data-testid="swx-channel-not-matched">
                    {t("swx:panel.order.notMatched")}
                  </Badge>
                )}
              </HStack>
              <ShipmentChannelSelect
                value={channelId ?? 0n}
                onChange={onChannel}
                placeholder={t("swx:panel.order.pickChannel")}
                disabled={disabled}
              />
            </Stack>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
