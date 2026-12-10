import { useEffect, useState } from "react";
import { Box, Button, Flex, Icon, Spinner, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft, FileSearch, ShoppingBag } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { EmptyHint } from "../../../../components/feedback/EmptyHint";
import { ProductListExternal } from "../../../../components/products/ProductListExternal";
import { useTeam } from "../../../../features/team/TeamContext";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { EXTENSION_SOURCE } from "../../../platform";
import { lineTitle } from "../../../shopee/draftPush";
import type { ShopeeOrderRead, ShopeeOrderSummaryRead } from "../../../shopee/types";
import { tiktokPanelPageOf } from "../../../tiktok/orders";
import { tiktokOrderUrl } from "../../../tiktok/types";
import type { TiktokOrderListTab, TiktokPanelPage } from "../../../tiktok/types";
import { useRereadTiktokOrderList, useTiktokOrderInfo } from "../tiktokOrders";
import { OrderCard } from "./OrderCard";
import { OrderList } from "./OrderList";

// THE PESANAN TAB ON A TIKTOK SHOP TAB (the-panel-also-reads-tiktok-shop, step 2 — #308): the panel's own screens, fed
// TikTok's reads (pages/sidepanel/tiktokOrders.ts — TiktokOrderService through the service worker) —
//   Seller Center's order LIST page → the list (components/OrderList.tsx): TikTok's tab name, its count, a row per
//        order with ITS MARK in our system (the-panel-marks-what-is-already-in-our-system — the same marks, matched on
//        the order number, TikTok's `main_order_id`); a row opens that order under "Kembali ke daftar", the list kept
//        mounted under it (Back returns to the same rows, no re-read) — as Shopee's
//   an order page → the order card (components/OrderCard.tsx, TikTok's) with its mark, and its lines
//   any other Seller Center page → asks to open the orders
// ⚠ my spec — what step 2 leaves out: Kirim (the send area, the channel picker — step 3) and Sinkronkan status (the
// list's checkboxes and bar — step 4): neither shows on a TikTok order yet. Signed out of the warehouse, the panel's
// login stands in for all of it (index.tsx `PanelMain`), as on a Shopee tab — the marks need the warehouse.
// Test ids: Shopee's on the shared screens (`swx-order-list…`, `swx-order-card`, `swx-mark-<number>`), each screen's
// root carrying `data-marketplace="tiktok"`; this view's own: `swx-panel-tiktok-orders`, `swx-tiktok-not-order`,
// `swx-tiktok-unread` (`data-order-id`), `swx-tiktok-order-loading`.

/** TikTok's name of a list tab — each key written out, so the extension's keys test sees it. */
export function tiktokTabName(tab: TiktokOrderListTab, t: TFunction): string {
  switch (tab) {
    case "to_ship":
      return t("swx:panel.tiktok.list.tab.to_ship");
    case "shipped":
      return t("swx:panel.tiktok.list.tab.shipped");
    case "completed":
      return t("swx:panel.tiktok.list.tab.completed");
    case "pending":
      return t("swx:panel.tiktok.list.tab.pending");
    case "cancellation":
      return t("swx:panel.tiktok.list.tab.cancellation");
    case "fail_delivery":
      return t("swx:panel.tiktok.list.tab.fail_delivery");
    default:
      return t("swx:panel.tiktok.list.tab.all");
  }
}

/** Pesanan's body on a TikTok Shop tab, signed in to the warehouse — the page `page` is (tiktok/types.ts). */
export function TiktokPanelBody({ page }: { page: TiktokPanelPage }) {
  return (
    <Box data-testid="swx-panel-tiktok-orders" data-page={page.kind}>
      <TiktokPage page={page} />
    </Box>
  );
}

function TiktokPage({ page }: { page: TiktokPanelPage }) {
  const { t } = useTranslation();
  const { ready, current } = useTeam();

  if (page.kind === "other") {
    return (
      <EmptyHint
        icon={ShoppingBag}
        title={t("swx:panel.tiktok.notOrder.title")}
        description={t("swx:panel.tiktok.notOrder.description")}
        testId="swx-tiktok-not-order"
      />
    );
  }

  // Another tab or sub-filter is another list: an order opened from the last one closes (the key).
  if (page.kind === "order-list") {
    return <TiktokOrderListBody key={page.url} page={page} />;
  }

  if (page.kind === "order-loading") {
    return <OrderLoading testId="swx-tiktok-order-loading" />;
  }

  if (page.kind === "unread") {
    // The order's number rides on a box that draws nothing (`display: contents`), for a story and a smoke to read.
    return (
      <Box display="contents" data-testid="swx-tiktok-unread" data-order-id={page.orderId}>
        <EmptyHint icon={FileSearch} title={t("swx:panel.tiktok.unread.title")} description={t("swx:panel.tiktok.unread.description")} />
      </Box>
    );
  }

  // The FIRST load of the memberships only (the marks are the team's), as on a Shopee order.
  if (!ready && current === null) {
    return (
      <Flex justify="center" py="section" data-testid="swx-panel-team-loading">
        <Spinner size="sm" />
      </Flex>
    );
  }

  return <TiktokOrderView key={page.read.orderSn} read={page.read} />;
}

/** The order read — its card (TikTok's, with its mark) and its lines; no Kirim yet (step 3). */
function TiktokOrderView({ read }: { read: ShopeeOrderRead }) {
  const { t } = useTranslation();

  return (
    <Stack gap="card" data-testid="swx-panel-order" data-marketplace="tiktok">
      <OrderCard read={read} marketplace={Marketplace.TIKTOK} />

      {/* The lines as the outside app sends them — the web app's own card for a draft's platform lines, as on a Shopee
          order (its caption names this extension). */}
      <ProductListExternal
        title={t("swx:panel.order.products")}
        source={EXTENSION_SOURCE}
        empty={t("swx:panel.order.noProducts")}
        items={read.lines.map((line, i) => ({
          id: i,
          name: lineTitle(line),
          quantity: line.quantity,
          price: line.unitPrice !== undefined ? BigInt(Math.round(line.unitPrice)) : undefined,
        }))}
      />
    </Stack>
  );
}

/** The order list of Seller Center's list page; a row opens that order under "Kembali ke daftar", the list kept mounted,
 *  hidden, under it (its rows and scroll, no re-read) — Shopee's `OrderListBody`. */
function TiktokOrderListBody({ page }: { page: Extract<TiktokPanelPage, { kind: "order-list" }> }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<ShopeeOrderSummaryRead | null>(null);
  const reread = useRereadTiktokOrderList(page.url);

  return (
    <>
      {open !== null && <TiktokListOrder key={open.orderId} order={open} onBack={() => setOpen(null)} />}
      <Box display={open !== null ? "none" : undefined}>
        <OrderList
          tab={page.tab}
          tabName={tiktokTabName(page.tab, t)}
          marketplace={Marketplace.TIKTOK}
          sync={false}
          state={page.list}
          refreshing={page.refreshing}
          onOpen={setOpen}
          onRetry={reread}
        />
      </Box>
    </>
  );
}

/** One order of the list: OrderInfo for its page (read in the Seller Center tab already open), drawn as an order page —
 *  reading, the order, or not read (logged). */
function TiktokListOrder({ order, onBack }: { order: ShopeeOrderSummaryRead; onBack: () => void }) {
  const { t } = useTranslation();
  const url = tiktokOrderUrl(order.orderId);
  const info = useTiktokOrderInfo(url, true);

  useEffect(() => {
    if (info.error) {
      console.warn("San Warehouse Extension: TikTok OrderInfo failed — the order from the list shows as not read", info.error);
    }
  }, [info.error]);

  return (
    <Stack gap="card" data-testid="swx-order-list-order" data-order-id={order.orderId}>
      <Button variant="ghost" size="xs" alignSelf="start" ms="-2" onClick={onBack} data-testid="swx-order-list-back">
        <Icon as={ArrowLeft} boxSize="4" />
        {t("swx:panel.list.back")}
      </Button>
      {info.isPending ? <OrderLoading testId="swx-order-list-order-loading" /> : <TiktokPage page={tiktokPanelPageOf(url, info)} />}
    </Stack>
  );
}

/** An order still reading. */
function OrderLoading({ testId }: { testId: string }) {
  const { t } = useTranslation();

  return (
    <Flex justify="center" align="center" gap="2" py="section" color="fg.muted" data-testid={testId}>
      <Spinner size="sm" />
      <Text fontSize="sm">{t("swx:panel.list.orderLoading")}</Text>
    </Flex>
  );
}
