import { useState } from "react";
import { Box, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { OrderStatusBadge, orderStatusMeta } from "../../../../components/badges/OrderStatusBadge";
import { ConfirmDialog } from "../../../../components/feedback/ConfirmDialog";
import { withStatusBadges } from "../../../../features/orders/OrderConfirmList";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { targetOf } from "../shipMove";
import type { ShipPick } from "../shipMove";

// SINKRONKAN STATUS ASKS FIRST (the-panel-sets-dikirim-when-shopee-has-shipped, its 🔄 *One Sinkronkan status*) — as
// the web app's Jadikan Dikirim and Selesaikan Order do (jadikan-dikirim-and-selesaikan-order-confirm-first): the shared
// ConfirmDialog in the main tone, its title the act's words (the list's *Sinkronkan status*, the card's button), then a
// list of each order — Shopee's number, OUR order's id, and its move from → to as the seller's badges:
//
//   Sinkronkan status
//   3 order akan diubah statusnya:
//   ┌ Nomor pesanan Shopee                   Pesanan kita ┐
//   │ 251208SWXS001                                #4501 │
//   │ [Sudah diserahkan] → [Dikirim]                     │
//   │ 251208SWXS002                                #4502 │
//   │ [Dikirim] → [Selesai]                              │
//   │ 251208SWXS003                                #4503 │
//   │ [Sudah diserahkan] → [Dikirim] → [Selesai]         │
//   └────────────────────────────────────────────────────┘
//                                  [Batal] [Sinkronkan status (3)]
//
// When every order makes the SAME move (one status to one target — #274's Jadikan Dikirim always), the sentence is the
// web app's naming the statuses as badges, from → to ("2 order yang statusnya [Sudah diserahkan] akan diubah menjadi
// [Dikirim]."; one order — the card — says its Shopee number); orders making different moves get a plain "n order akan
// diubah statusnya:". The list is a plain one, not the web app's OrderConfirmList, whose columns are a resi, the Order
// ID and our courier, none of which a Shopee row carries. On a TikTok Shop order (the-panel-also-reads-tiktok-shop,
// step 4 — #310) the number's column says TikTok Shop's (`marketplace`); everything else is the same. Test ids:
// `swx-ship-confirm` (the body, `data-count`, `data-marketplace`), `swx-ship-confirm-message`, `swx-ship-confirm-number-head`,
// `swx-ship-confirm-order-<order_sn>` (`data-from`, `data-to` — status ids — and `data-steps`; + `-sn-`, `-id-`,
// `-move-`); the buttons are ConfirmDialog's `confirm-action` / `confirm-dismiss`.
export function ShipConfirm({
  picks,
  marketplace = Marketplace.SHOPEE,
  title,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  /** The orders it asks about; `null` while nothing is asked. */
  picks: ShipPick[] | null;
  /** Whose order numbers they are — Shopee's (the default) or TikTok Shop's: the number column's words. */
  marketplace?: Marketplace.SHOPEE | Marketplace.TIKTOK;
  /** The act's words — the list's Sinkronkan status, the card's button. */
  title: string;
  /** The yes — the act's words, with the count on the list. */
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const tiktok = marketplace === Marketplace.TIKTOK;
  // What it asked last — kept while it closes, so it never empties as it fades.
  const [shown, setShown] = useState<ShipPick[] | null>(picks);
  if (picks && picks !== shown) setShown(picks);

  if (!shown || shown.length === 0) return null;

  const first = shown[0]!;
  const sameMove = shown.every((pick) => pick.from === first.from && targetOf(pick) === targetOf(first));
  const badge = (status: OrderStatus) => <OrderStatusBadge status={status} />;

  return (
    <ConfirmDialog
      open={picks !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      confirmLabel={confirmLabel}
      destructive={false}
      onConfirm={onConfirm}
    >
      <Stack gap="field" data-testid="swx-ship-confirm" data-count={shown.length} data-marketplace={tiktok ? "tiktok" : "shopee"}>
        <Text lineHeight="tall" data-testid="swx-ship-confirm-message">
          {sameMove
            ? withStatusBadges(
                shown.length === 1
                  ? t("swx:panel.ship.confirmOne", { ref: first.orderSn })
                  : t("swx:panel.ship.confirmMany", { n: shown.length }),
                { from: first.from, to: targetOf(first) },
                badge,
              )
            : t("swx:panel.ship.confirmMixed", { n: shown.length })}
        </Text>

        <Box borderWidth="1px" borderRadius="l2" maxH="min(40dvh, 20rem)" layerStyle="scrollList" pe="0">
          <Box
            display="grid"
            gridTemplateColumns="minmax(0, 1fr) auto"
            columnGap="3"
            px="3"
            py="1.5"
            borderBottomWidth="1px"
            bg="bg.muted"
            fontSize="xs"
            fontWeight="bold"
            color="fg.muted"
            position="sticky"
            top="0"
            zIndex="1"
          >
            <Text data-testid="swx-ship-confirm-number-head">{tiktok ? t("swx:panel.ship.tiktokNumber") : t("swx:panel.ship.shopeeNumber")}</Text>
            <Text textAlign="end">{t("swx:panel.ship.ourOrder")}</Text>
          </Box>
          {shown.map((pick) => (
            <Box
              key={pick.orderSn}
              px="3"
              py="2"
              borderBottomWidth="1px"
              _last={{ borderBottomWidth: "0" }}
              fontSize="sm"
              data-testid={`swx-ship-confirm-order-${pick.orderSn}`}
              data-from={orderStatusMeta(pick.from)?.id ?? "unknown"}
              data-to={orderStatusMeta(targetOf(pick))?.id ?? "unknown"}
              data-steps={pick.moves.length}
            >
              <Box display="grid" gridTemplateColumns="minmax(0, 1fr) auto" columnGap="3" alignItems="center">
                <Text fontFamily="mono" fontWeight="bold" truncate data-testid={`swx-ship-confirm-sn-${pick.orderSn}`}>
                  {pick.orderSn}
                </Text>
                <Text color="fg.muted" data-testid={`swx-ship-confirm-id-${pick.orderSn}`}>
                  #{pick.orderId.toString()}
                </Text>
              </Box>
              <HStack gap="1" mt="1" wrap="wrap" data-testid={`swx-ship-confirm-move-${pick.orderSn}`}>
                <OrderStatusBadge status={pick.from} />
                {pick.moves.map((to) => (
                  <HStack key={to} gap="1">
                    <Icon as={ArrowRight} boxSize="3.5" color="fg.muted" />
                    <OrderStatusBadge status={to} />
                  </HStack>
                ))}
              </HStack>
            </Box>
          ))}
        </Box>
      </Stack>
    </ConfirmDialog>
  );
}
