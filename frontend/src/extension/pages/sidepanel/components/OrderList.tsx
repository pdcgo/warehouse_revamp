import { Badge, Box, Button, chakra, Flex, HStack, Icon, Spinner, Stack, Text } from "@chakra-ui/react";
import { CloudOff, Inbox, LogIn, Package, RotateCw, Truck } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { MarketplaceBadge } from "../../../../components/badges/MarketplaceBadge";
import { EmptyHint } from "../../../../components/feedback/EmptyHint";
import { RefreshOverlay } from "../../../../components/feedback/RefreshOverlay";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { formatRupiah } from "../../../../lib/money";
import type { OrderListState, ShopeeOrderListRead, ShopeeOrderListTab, ShopeeOrderSummaryRead } from "../../../shopee/types";
import type { SystemMark as Mark } from "../marks";
import { useSystemMarks } from "../queries";
import { SystemMark } from "./SystemMark";

// THE SHOPEE ORDER LIST IN THE SIDE PANEL — when the active tab is Seller Centre's order LIST page, what
// `ShopeeOrderService.ExtractOrderList` answers for it (the-panel-lists-the-shopee-order-list,
// docs/technical/frontend/san_warehouse_extension_decision.md):
//   a header   Shopee's mark, the tab's name (Semua / Belum Bayar / Perlu Dikirim / Dikirim / Selesai) and the count —
//              "40 dari 120" when the tab holds more than its first page, else "12 di tab ini"
//   a row per order, in Shopee's order — a BUTTON that opens the order (pages/sidepanel/index.tsx): its number, Shopee's
//              status as a badge, the buyer, the first item + "+N lainnya", the total (Rp) and the courier; what Shopee
//              did not show is SAID ("Not on the page"), never a blank
//   the states loading · empty ("Tidak ada pesanan di tab ini") · not signed in to Seller Centre · failed (Coba Lagi)
// A re-read under rows already drawn (a `?type=` switch) keeps them, dimmed, behind `RefreshOverlay` — rule 10.
// Each row also carries the order's MARK in our system (the-panel-marks-what-is-already-in-our-system): its status in
// the team's orders, else Draf, else nothing — under Shopee's own status, on the buyer's line, read for the rows shown
// at once (`useSystemMarks`).

export function OrderList({
  tab,
  state,
  refreshing,
  onOpen,
  onRetry,
}: {
  /** The tab the rows are of — the page's, known from its address before any answer. */
  tab: ShopeeOrderListTab;
  state: OrderListState;
  /** A re-read runs under rows already drawn. */
  refreshing: boolean;
  onOpen: (order: ShopeeOrderSummaryRead) => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const orders = state.kind === "listed" ? state.list.orders : [];
  const marks = useSystemMarks(orders.map((order) => order.orderSn));

  return (
    <Stack gap="card" data-testid="swx-order-list" data-tab={tab}>
      <ListHeader tab={tab} list={state.kind === "listed" ? state.list : undefined} />

      {state.kind === "loading" && (
        <Flex justify="center" align="center" gap="2" py="section" color="fg.muted" data-testid="swx-order-list-loading">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("swx:panel.list.loading")}</Text>
        </Flex>
      )}

      {state.kind === "not-signed-in" && (
        <EmptyHint
          icon={LogIn}
          title={t("swx:panel.list.notSignedIn.title")}
          description={t("swx:panel.list.notSignedIn.description")}
          testId="swx-order-list-not-signed-in"
        />
      )}

      {state.kind === "failed" && (
        <EmptyHint
          icon={CloudOff}
          title={t("swx:panel.list.failed.title")}
          description={t("swx:panel.list.failed.description")}
          action={
            <Button variant="outline" onClick={onRetry} data-testid="swx-order-list-retry">
              <Icon as={RotateCw} boxSize="4" />
              {t("swx:panel.list.failed.retry")}
            </Button>
          }
          testId="swx-order-list-failed"
        />
      )}

      {state.kind === "listed" && state.list.orders.length === 0 && (
        <EmptyHint
          icon={Inbox}
          title={t("swx:panel.list.empty.title")}
          description={t("swx:panel.list.empty.description")}
          testId="swx-order-list-empty"
        />
      )}

      {state.kind === "listed" && state.list.orders.length > 0 && (
        <RefreshOverlay busy={refreshing}>
          <Stack gap="2" data-testid="swx-order-list-rows">
            {state.list.orders.map((order) => (
              <OrderRow
                key={order.orderId}
                order={order}
                mark={order.orderSn !== "" ? marks.data?.[order.orderSn] : undefined}
                onOpen={() => onOpen(order)}
              />
            ))}
          </Stack>
        </RefreshOverlay>
      )}
    </Stack>
  );
}

/** The tab's name as Seller Centre's list says it — each key written out, so the extension's keys test sees it. */
function tabName(tab: ShopeeOrderListTab, t: TFunction): string {
  switch (tab) {
    case "unpaid":
      return t("swx:panel.list.tab.unpaid");
    case "toship":
      return t("swx:panel.list.tab.toship");
    case "shipping":
      return t("swx:panel.list.tab.shipping");
    case "completed":
      return t("swx:panel.list.tab.completed");
    default:
      return t("swx:panel.list.tab.all");
  }
}

/** The tab's name and Shopee's mark; the count once the answer is in. */
function ListHeader({ tab, list }: { tab: ShopeeOrderListTab; list: ShopeeOrderListRead | undefined }) {
  const { t } = useTranslation();
  const shown = list?.orders.length ?? 0;

  return (
    <HStack justify="space-between" gap="2" data-testid="swx-order-list-header">
      <HStack gap="2" minW="0">
        <MarketplaceBadge marketplace={Marketplace.SHOPEE} />
        <Text fontSize="md" fontWeight="bold" truncate data-testid="swx-order-list-tab">
          {tabName(tab, t)}
        </Text>
      </HStack>
      {list !== undefined && list.orders.length > 0 && (
        <Text fontSize="sm" color="fg.muted" flexShrink={0} data-testid="swx-order-list-count">
          {list.total > shown ? t("swx:panel.list.countOf", { shown, total: list.total }) : t("swx:panel.list.count", { n: shown })}
        </Text>
      )}
    </HStack>
  );
}

/**
 * One order — a card that opens the order. The card's BUTTON is its number, stretched over the whole card (its
 * `::before`), so a click anywhere on the card opens the order as before; the mark is a LINK into the web app, so it
 * sits beside the button (never inside it) and above the stretch.
 */
function OrderRow({ order, mark, onOpen }: { order: ShopeeOrderSummaryRead; mark: Mark | undefined; onOpen: () => void }) {
  const { t } = useTranslation();
  const id = order.orderId;
  const [first, ...rest] = order.lines;
  const missing = t("swx:panel.order.missing");

  return (
    <Box
      position="relative"
      w="full"
      borderWidth="1px"
      borderColor="border"
      rounded="l2"
      px="3"
      py="2.5"
      bg="bg.panel"
      transitionProperty="background, border-color"
      transitionDuration="fast"
      _hover={{ bg: "bg.subtle", borderColor: "border.emphasized" }}
    >
      <Stack gap="1.5">
        <HStack justify="space-between" gap="2" align="start">
          <chakra.button
            type="button"
            onClick={onOpen}
            textAlign="start"
            minW="0"
            cursor="pointer"
            _before={{ content: '""', position: "absolute", inset: "0", rounded: "l2" }}
            _focusVisible={{
              outline: "none",
              _before: { outlineWidth: "2px", outlineStyle: "solid", outlineOffset: "2px", outlineColor: "colorPalette.focusRing" },
            }}
            data-testid={`swx-order-list-row-${id}`}
          >
            <Text as="span" display="block" fontSize="sm" fontWeight="bold" fontFamily="mono" truncate data-testid={`swx-order-list-number-${id}`}>
              {order.orderSn !== "" ? order.orderSn : t("swx:panel.list.noNumber")}
            </Text>
          </chakra.button>
          {order.status !== undefined && (
            <Badge size="sm" variant="subtle" colorPalette="gray" flexShrink={0} data-testid={`swx-order-list-status-${id}`}>
              {order.status}
            </Badge>
          )}
        </HStack>

        <HStack justify="space-between" gap="2">
          <Text fontSize="sm" color={order.buyerUsername !== undefined ? "fg" : "fg.muted"} truncate data-testid={`swx-order-list-buyer-${id}`}>
            {order.buyerUsername ?? missing}
          </Text>
          <SystemMark orderSn={order.orderSn} mark={mark} />
        </HStack>

        <HStack gap="1.5" minW="0" fontSize="sm" color="fg.muted">
          <Icon as={Package} boxSize="3.5" flexShrink={0} />
          <Text truncate data-testid={`swx-order-list-item-${id}`}>
            {first === undefined
              ? t("swx:panel.list.noItem")
              : `${first.name ?? missing}${first.quantity !== undefined ? ` ×${first.quantity}` : ""}`}
          </Text>
          {rest.length > 0 && (
            <Text flexShrink={0} color="fg" data-testid={`swx-order-list-more-${id}`}>
              {t("swx:panel.list.more", { n: rest.length })}
            </Text>
          )}
        </HStack>

        <HStack justify="space-between" gap="2">
          <Text fontSize="sm" fontWeight="bold" data-testid={`swx-order-list-total-${id}`}>
            {order.total !== undefined ? formatRupiah(order.total) : missing}
          </Text>
          <HStack gap="1" minW="0" fontSize="sm" color="fg.muted">
            <Icon as={Truck} boxSize="3.5" flexShrink={0} />
            <Text truncate data-testid={`swx-order-list-courier-${id}`}>
              {order.courier ?? missing}
            </Text>
          </HStack>
        </HStack>
      </Stack>
    </Box>
  );
}
