import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Box, Button, Flex, HStack, Icon, IconButton, Spinner, Stack, Tabs, Text } from "@chakra-ui/react";
import { ArrowLeft, FileSearch, Settings, ShoppingBag } from "lucide-react";
import { useTranslation } from "react-i18next";

import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ProductListExternal } from "../../../components/products/ProductListExternal";
import { useAuth } from "../../../features/auth/AuthContext";
import { useTeam } from "../../../features/team/TeamContext";
import { useShipmentChannelOptions } from "../../../features/shipment/queries";
import { LanguageSwitch } from "../../../layouts/PreferenceSwitches";
import { LoginPage } from "../../../pages/login";
import { marketplaceOfUrl } from "../../marketplace";
import type { Marketplace } from "../../marketplace";
import { EXTENSION_SOURCE } from "../../platform";
import { matchChannel } from "../../shopee/courier";
import { lineTitle } from "../../shopee/draftPush";
import { panelPageOf } from "../../shopee/orderInfo";
import { shopeeOrderUrl } from "../../shopee/types";
import type { PanelPage, ShopeeOrderRead, ShopeeOrderSummaryRead } from "../../shopee/types";
import type { TiktokPanelPage } from "../../tiktok/types";
import { ExtensionTeamProvider } from "../../team";
import { OrderCard } from "./components/OrderCard";
import { OrderList } from "./components/OrderList";
import { SendCard } from "./components/SendCard";
import { SettingsView } from "./components/SettingsView";
import { SettlementList } from "./components/SettlementList";
import { ShopTitle } from "./components/ShopTitle";
import { TiktokPanelBody } from "./components/TiktokOrders";
import { TiktokSettlementList } from "./components/TiktokSettlementList";
import { useOrderInfo, usePanelPage, useRereadOrderList } from "./queries";
import { DetectedShopProvider, detectedShopOf, detectedTiktokShopOf } from "./shopMemory";
import type { DetectedShop } from "./shopMemory";
import { useShopUsername } from "./shopUsername";
import type { PanelShop } from "./shopUsername";
import { useTiktokPanelPage } from "./tiktokOrders";
import { useTiktokShop } from "./tiktokShop";
import type { TiktokPanelShop } from "./tiktokShop";

// CHROME'S SIDE PANEL — the extension's working surface (it-works-in-chromes-side-panel-opened-from-the-popup), laid
// out for 400px and holding at 360. One panel per TAB — the tab the popup's Open was pressed on, the only tab showing
// it (the-side-panel-belongs-to-the-tab-it-was-opened-on) — following what that tab loads:
//   signed out            → the app's own login page (the same AuthService.Login, the same token storage)
//   not a Shopee order    → asks to open one
//   a Shopee order, read  → the order, its lines, and Send To with Send as Draft
//   Seller Centre's order LIST → the tab's orders (ExtractOrderList); a row opens that order as above, under "Back to
//                           the List" (the-panel-lists-the-shopee-order-list)
// `page` is what the active tab is — the live entry derives it from the tab's address; the stories hand it in.
//
// The HEADER is on every state, signed out and loading too: its ⚙ opens Settings (the server's address, Sign Out —
// *The panel's sign-out button becomes Settings*), and the address must be reachable before signing in to another
// server. Settings takes the panel's place (no dialog over a 400px column) and the header's back ← returns; the
// panel's work stays mounted under it, so a half-filled Send To is still there on the way back. Its title is the shop
// signed in to Seller Centre — `shop`, its Shopee username (*The side panel's title is the shop's Shopee username*;
// the live entry's `SidePanelForTab` reads it, shopUsername.ts) — and the extension's name while that is not known
// (components/ShopTitle.tsx); Settings keeps its own.
//
// UNDER THE HEADER, TWO TABS (the-panel-has-two-tabs-pesanan-and-penyelesaian): Pesanan holds every state above, as it
// was; Penyelesaian lists Seller Centre's income — Pending and Sudah Dilepas (penyelesaian-lists-shopees-income,
// components/SettlementList.tsx), read only once its tab is picked. Settings covers the tabs too.
//
// THE MARKETPLACE PICKS THE VIEW (the-panel-also-reads-tiktok-shop): `marketplace` is the active tab's (marketplace.ts
// `marketplaceOfUrl`). A Shopee tab — and any other page — is the panel above, exactly as before; a TikTok Shop tab names
// the TikTok shop Seller Center has open in the header (`tiktokShop` — step 1, #307; *TikTok Shop* while unknown), and
// its Pesanan shows TikTok's orders (`tiktokPage` — step 2, #308, components/TiktokOrders.tsx: the order list and the
// order card on the same screens, each with its mark; signed out, the login as on a Shopee tab), and its Penyelesaian
// lists Seller Center's Transaksi page — Selesai | Untuk Dibayar (step 5, #311, components/TiktokSettlementList.tsx;
// it reads Seller Center only, so signed out too). Each marketplace's Penyelesaian list, once opened, stays mounted and
// still while the other marketplace's tab is active, so a return finds it as it was left.
//
// THE DETECTED SHOP each marketplace's shop pickers remember their pick for (shopMemory.ts — *The panel remembers which of
// our shops a Seller Centre shop is*, keyed per marketplace): the Shopee header's shop around the whole panel, as before
// — so Shopee's pickers, the hidden Penyelesaian's too, keep theirs while a TikTok tab is active — and the TikTok shop
// around the TikTok view, where step 3's pickers will read it.
export function SidePanel({
  page,
  shop,
  tiktokShop,
  tiktokPage = { kind: "other" },
  marketplace,
}: {
  page: PanelPage;
  shop?: PanelShop;
  tiktokShop?: TiktokPanelShop;
  /** What Pesanan shows on a TikTok Shop tab — the live entry's `useTiktokPanelPage`; a story hands it in. */
  tiktokPage?: TiktokPanelPage;
  marketplace?: Marketplace;
}) {
  const { identity } = useAuth();
  const [settings, setSettings] = useState(false);
  // THE PICKED TAB — Pesanan each time the panel opens (a new page, so a new state), and kept while it stays open. Held
  // HERE, above everything the page decides: the active Shopee tab changing (`page`) never resets it, nor does signing
  // in (the team provider then wraps the panel, which mounts it again).
  const [tab, setTab] = useState<PanelTab>("order");
  const tiktok = marketplace === "tiktok";
  const detectedTiktok = detectedTiktokShopOf(tiktokShop);

  const panel = (
    <Stack gap="0" minH="100dvh" data-testid="swx-panel" data-marketplace={tiktok ? "tiktok" : "shopee"}>
      <PanelHeader
        settings={settings}
        shop={shop}
        tiktokShop={tiktokShop}
        marketplace={marketplace}
        onOpen={() => setSettings(true)}
        onBack={() => setSettings(false)}
      />
      {settings && (
        <Box p="card" flex="1">
          <SettingsView onSignedOut={() => setSettings(false)} />
        </Box>
      )}
      <Flex direction="column" flex="1" display={settings ? "none" : "flex"} data-testid="swx-panel-main">
        <PanelTabs tab={tab} onTab={setTab} tiktok={tiktok} tiktokDetected={detectedTiktok}>
          {tiktok ? (
            <DetectedShopProvider shop={detectedTiktok}>
              <PanelMain>
                <TiktokPanelBody page={tiktokPage} />
              </PanelMain>
            </DetectedShopProvider>
          ) : (
            <PanelMain>
              <PanelBody page={page} />
            </PanelMain>
          )}
        </PanelTabs>
      </Flex>
    </Stack>
  );

  // The Shopee header's shop is what Shopee's shop pickers remember their pick for (Kirim's and Sinkron ke toko's —
  // shopMemory.ts, *The panel remembers which of our shops a Seller Centre shop is*); the TikTok view has its own.
  return (
    <DetectedShopProvider shop={detectedShopOf(shop)}>
      {identity ? <ExtensionTeamProvider>{panel}</ExtensionTeamProvider> : panel}
    </DetectedShopProvider>
  );
}

/** The panel's two tabs: Pesanan (every state the panel had before them) and Penyelesaian. */
type PanelTab = "order" | "settlement";

/**
 * THE TAB ROW AND ITS TWO PANELS — the web app's tab look (the `line` tabs of theme.ts: the picked tab bold in the main
 * tone, ONE underline sliding to it) across the column's whole width, named with the app's own menu words (`nav.orders`,
 * `nav.settlement`). Both panels stay mounted: back on Pesanan, the order, a half-filled Send To and an order opened from
 * the list are as they were left, and nothing is read again. Pesanan adds no padding of its own — what it holds lays
 * itself out as it did under the header — and still fills the column, so the signed-out login keeps the panel to the
 * window's height.
 */
function PanelTabs({
  tab,
  onTab,
  tiktok,
  tiktokDetected,
  children,
}: {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  tiktok: boolean;
  /** The TikTok shop the TikTok view's pickers read (shopMemory.ts) — Penyelesaian's TikTok side gets it too. */
  tiktokDetected: DetectedShop | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  // Penyelesaian's list mounts the first time its tab is picked — it reads only then, never on the panel's open — and
  // stays mounted after, as Pesanan does (its segment and period kept); it reads again each time it is picked. Each
  // marketplace has its own list, mounted on the tab's first pick on a tab of ITS marketplace (each calls a
  // provider-only hook — mounted early, it would crash every story rendering the panel without that provider): Shopee's
  // wallet on a Shopee tab (and any other page), TikTok's Transaksi on a TikTok Shop tab (step 5 of
  // the-panel-also-reads-tiktok-shop). The other marketplace's list, once opened, stays mounted, hidden and still, until
  // a tab of its marketplace is back — so a return finds it as it was left.
  const [settlementOpened, setSettlementOpened] = useState(tab === "settlement" && !tiktok);
  if (tab === "settlement" && !settlementOpened && !tiktok) {
    setSettlementOpened(true);
  }
  const [tiktokSettlementOpened, setTiktokSettlementOpened] = useState(tab === "settlement" && tiktok);
  if (tab === "settlement" && !tiktokSettlementOpened && tiktok) {
    setTiktokSettlementOpened(true);
  }

  return (
    <Tabs.Root
      value={tab}
      onValueChange={(e) => onTab(e.value as PanelTab)}
      display="flex"
      flexDirection="column"
      flex="1"
      data-testid="swx-tabs"
    >
      <Tabs.List px="card" data-testid="swx-tabs-list">
        <Tabs.Trigger value="order" data-testid="swx-tab-order">
          {t("nav.orders")}
        </Tabs.Trigger>
        <Tabs.Trigger value="settlement" data-testid="swx-tab-settlement">
          {t("nav.settlement")}
        </Tabs.Trigger>
        {/* One underline, sliding to the picked tab (motion-is-small-quick-and-shared). */}
        <Tabs.Indicator />
      </Tabs.List>

      {/* A tab here switches the VIEW, so its panel fades in place (`swap`). */}
      <Tabs.Content value="order" p="0" flex="1" display="flex" flexDirection="column" animationStyle="swap">
        {children}
      </Tabs.Content>

      <Tabs.Content value="settlement" p="card" animationStyle="swap" data-testid="swx-panel-settlement">
        {/* Seller Center's Transaksi page (TiktokSettlementList.tsx) — it reads only while this tab is picked on a
            TikTok Shop tab; on a Shopee tab it stays mounted, hidden and still. */}
        {tiktokSettlementOpened && (
          <Box display={tiktok ? "contents" : "none"} data-testid="swx-tiktok-settlement-panel">
            <DetectedShopProvider shop={tiktokDetected}>
              <TiktokSettlementList active={tab === "settlement" && tiktok} />
            </DetectedShopProvider>
          </Box>
        )}
        {/* Seller Centre's income — it reads only while this tab is the one picked, never on the panel's open, and never
            while a TikTok Shop tab is active (`display: contents` draws no box of its own: the list lays out as before). */}
        {settlementOpened && (
          <Box display={tiktok ? "none" : "contents"} data-testid="swx-settlement-shopee">
            <SettlementList active={tab === "settlement" && !tiktok} />
          </Box>
        )}
      </Tabs.Content>
    </Tabs.Root>
  );
}

/**
 * The panel for ITS TAB'S ADDRESS — the live entry's (entries/sidepanel/main.tsx: the tab it was opened on, followed as
 * it loads other pages): its page is what the service
 * worker's `ShopeeOrderService.OrderInfo` answers for that address (`usePanelPage`), and its header names the shop
 * signed in to Seller Centre (`useShopUsername` — read when the panel opens and again when the tab becomes a Seller
 * Centre page) or, on a TikTok Shop tab, the TikTok shop Seller Center has open (`useTiktokShop` — read only there),
 * all through the one transport seam (services/serviceWorkerTransport.tsx), so a story hands it
 * `createRouterTransport` over the same routes.
 */
export function SidePanelForTab({ url }: { url: string | undefined }) {
  const page = usePanelPage(url);
  const shop = useShopUsername(url);
  const tiktokShop = useTiktokShop(url);
  const tiktokPage = useTiktokPanelPage(url);

  return <SidePanel page={page} shop={shop} tiktokShop={tiktokShop} tiktokPage={tiktokPage} marketplace={marketplaceOfUrl(url)} />;
}

/** Pesanan's frame: the first sign-in check, else the login (signed out), else `children` — the marketplace's body. */
function PanelMain({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { identity, ready } = useAuth();

  if (!ready) {
    return (
      <Flex flex="1" align="center" justify="center" gap="2" color="fg.muted" data-testid="swx-panel-loading">
        <Spinner size="sm" />
        <Text fontSize="sm">{t("swx:panel.loading")}</Text>
      </Flex>
    );
  }

  // SIGNED OUT: the web app's login page as it is — its form fits the column, and signing in here signs the popup in
  // too ("remember me", on by default, keeps the token in the extension's localStorage). The page centres its card in
  // a whole screen (min-height 100dvh); under the header it fills what is left instead, so the panel does not scroll.
  if (!identity) {
    return (
      <Flex direction="column" flex="1" css={{ "& > div": { minHeight: "0", flex: "1" } }} data-testid="swx-panel-signed-out">
        <LoginPage />
      </Flex>
    );
  }

  return (
    <Box p="card" flex="1">
      {children}
    </Box>
  );
}

function PanelHeader({
  settings,
  shop,
  tiktokShop,
  marketplace,
  onOpen,
  onBack,
}: {
  settings: boolean;
  shop: PanelShop | undefined;
  tiktokShop: TiktokPanelShop | undefined;
  marketplace: Marketplace | undefined;
  onOpen: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();

  return (
    <HStack
      justify="space-between"
      gap="2"
      px="card"
      py="2.5"
      borderBottomWidth="1px"
      borderColor="border"
      data-testid="swx-panel-header"
    >
      {settings ? (
        <HStack gap="1" minW="0">
          <IconButton
            aria-label={t("swx:settings.back")}
            title={t("swx:settings.back")}
            variant="ghost"
            size="xs"
            onClick={onBack}
            data-testid="swx-settings-back"
          >
            <Icon as={ArrowLeft} boxSize="4" />
          </IconButton>
          <Text fontSize="sm" fontWeight="bold" truncate data-testid="swx-settings-title">
            {t("swx:settings.title")}
          </Text>
        </HStack>
      ) : (
        <ShopTitle shop={shop} tiktokShop={tiktokShop} marketplace={marketplace} />
      )}
      <HStack gap="2" flexShrink={0}>
        <LanguageSwitch size="md" />
        {!settings && (
          <IconButton
            aria-label={t("swx:panel.settings")}
            title={t("swx:panel.settings")}
            variant="ghost"
            size="xs"
            onClick={onOpen}
            data-testid="swx-panel-settings"
          >
            <Icon as={Settings} boxSize="4" />
          </IconButton>
        )}
      </HStack>
    </HStack>
  );
}

function PanelBody({ page }: { page: PanelPage }) {
  const { t } = useTranslation();
  const { ready, current } = useTeam();

  if (page.kind === "other") {
    return (
      <EmptyHint
        icon={ShoppingBag}
        title={t("swx:panel.notOrder.title")}
        description={t("swx:panel.notOrder.description")}
        testId="swx-panel-not-order"
      />
    );
  }

  // A `?type=` switch is another list: an order opened from the last one closes (the key).
  if (page.kind === "order-list") {
    return <OrderListBody key={page.url} page={page} />;
  }

  if (page.kind === "shopee-unread") {
    // The order's id as the service worker answered it rides on a box that draws nothing (`display: contents`), so the
    // "not read yet" state looks as it did; a story and the extension's smoke read it from `data-order-id`.
    return (
      <Box display="contents" data-testid="swx-panel-unread-order" data-order-id={page.orderId}>
        <EmptyHint
          icon={FileSearch}
          title={t("swx:panel.unread.title")}
          description={t("swx:panel.unread.description")}
          testId="swx-panel-unread"
        />
      </Box>
    );
  }

  // The FIRST load of the memberships only: a team picked in Send To re-reads them under the order already drawn
  // (the current team stays until the new one lands), so the order never blanks while the team changes.
  if (!ready && current === null) {
    return (
      <Flex justify="center" py="section" data-testid="swx-panel-team-loading">
        <Spinner size="sm" />
      </Flex>
    );
  }

  // Another order is another form: every pick starts over.
  return <OrderView key={page.read.orderSn} read={page.read} />;
}

function OrderView({ read }: { read: ShopeeOrderRead }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  // THE COURIER → OUR CHANNEL, by the extension (the-app-converts-the-courier-to-a-channel-id); the person's pick wins.
  const channels = useShipmentChannelOptions();
  const matched = matchChannel(read.courier, channels.data ?? []);
  const [channelPick, setChannelPick] = useState<bigint | null>(null);
  const channelId = channelPick ?? matched;

  return (
    <Stack gap="card" data-testid="swx-panel-order">
      <OrderCard read={read} channelId={channelId} matched={matched} onChannel={setChannelPick} disabled={busy} />

      {/* The lines as the outside app sends them — the web app's own card for a draft's platform lines, so the
          panel shows them the way the draft page will (its caption names this extension, the draft's `source`). */}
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

      <SendCard read={read} channelId={channelId} onBusy={setBusy} />
    </Stack>
  );
}

/**
 * SELLER CENTRE'S ORDER LIST (the-panel-lists-the-shopee-order-list): ExtractOrderList's read of the tab, as a list; a
 * row opens that order — OrderInfo for its order page, drawn as an order page's — under "Back to the List". ⚠ my spec:
 * the list stays mounted, hidden, under the open order, so Back returns to it as it was (its rows and scroll, no
 * re-read); Try Again on a failed list reads it once more.
 */
function OrderListBody({ page }: { page: Extract<PanelPage, { kind: "order-list" }> }) {
  const [open, setOpen] = useState<ShopeeOrderSummaryRead | null>(null);
  const reread = useRereadOrderList(page.url);

  return (
    <>
      {open !== null && <ListOrder key={open.orderId} order={open} onBack={() => setOpen(null)} />}
      <Box display={open !== null ? "none" : undefined}>
        <OrderList tab={page.tab} state={page.list} refreshing={page.refreshing} onOpen={setOpen} onRetry={reread} />
      </Box>
    </>
  );
}

/** One order of the list: OrderInfo for its page (a background tab, as for any order page), drawn the way the panel
 *  draws an order page — reading, the order with Send To, or not read (logged). */
function ListOrder({ order, onBack }: { order: ShopeeOrderSummaryRead; onBack: () => void }) {
  const { t } = useTranslation();
  const url = shopeeOrderUrl(order.orderId);
  const info = useOrderInfo(url, true);

  useEffect(() => {
    if (info.error) {
      console.warn("San Warehouse Extension: OrderInfo failed — the order from the list shows as not read", info.error);
    }
  }, [info.error]);

  return (
    <Stack gap="card" data-testid="swx-order-list-order" data-order-id={order.orderId}>
      <Button variant="ghost" size="xs" alignSelf="start" ms="-2" onClick={onBack} data-testid="swx-order-list-back">
        <Icon as={ArrowLeft} boxSize="4" />
        {t("swx:panel.list.back")}
      </Button>
      {info.isPending ? (
        <Flex justify="center" align="center" gap="2" py="section" color="fg.muted" data-testid="swx-order-list-order-loading">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("swx:panel.list.orderLoading")}</Text>
        </Flex>
      ) : (
        <PanelBody page={panelPageOf(url, info.data)} />
      )}
    </Stack>
  );
}
