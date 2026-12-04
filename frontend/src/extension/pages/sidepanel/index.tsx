import { useEffect, useState } from "react";
import { Box, Button, Flex, HStack, Icon, IconButton, Spinner, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft, FileSearch, Settings, ShoppingBag } from "lucide-react";
import { useTranslation } from "react-i18next";

import { StorefrontMark } from "../../components/StorefrontMark";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ProductListExternal } from "../../../components/products/ProductListExternal";
import { useAuth } from "../../../features/auth/AuthContext";
import { useTeam } from "../../../features/team/TeamContext";
import { useShipmentChannelOptions } from "../../../features/shipment/queries";
import { LanguageSwitch } from "../../../layouts/PreferenceSwitches";
import { LoginPage } from "../../../pages/login";
import { EXTENSION_SOURCE } from "../../platform";
import { matchChannel } from "../../shopee/courier";
import { lineTitle } from "../../shopee/draftPush";
import { panelPageOf } from "../../shopee/orderInfo";
import { shopeeOrderUrl } from "../../shopee/types";
import type { PanelPage, ShopeeOrderRead, ShopeeOrderSummaryRead } from "../../shopee/types";
import { ExtensionTeamProvider } from "../../team";
import { OrderCard } from "./components/OrderCard";
import { OrderList } from "./components/OrderList";
import { SendCard } from "./components/SendCard";
import { SettingsView } from "./components/SettingsView";
import { useOrderInfo, usePanelPage, useRereadOrderList } from "./queries";

// CHROME'S SIDE PANEL — the extension's working surface (it-works-in-chromes-side-panel-opened-from-the-popup), laid
// out for 400px and holding at 360. One panel per window, following the active tab:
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
// panel's work stays mounted under it, so a half-filled Send To is still there on the way back.
export function SidePanel({ page }: { page: PanelPage }) {
  const { identity } = useAuth();
  const [settings, setSettings] = useState(false);

  const panel = (
    <Stack gap="0" minH="100dvh" data-testid="swx-panel">
      <PanelHeader settings={settings} onOpen={() => setSettings(true)} onBack={() => setSettings(false)} />
      {settings && (
        <Box p="card" flex="1">
          <SettingsView onSignedOut={() => setSettings(false)} />
        </Box>
      )}
      <Flex direction="column" flex="1" display={settings ? "none" : "flex"} data-testid="swx-panel-main">
        <PanelMain page={page} />
      </Flex>
    </Stack>
  );

  return identity ? <ExtensionTeamProvider>{panel}</ExtensionTeamProvider> : panel;
}

/**
 * The panel for the ACTIVE TAB'S ADDRESS — the live entry's (entries/sidepanel/main.tsx): its page is what the service
 * worker's `ShopeeOrderService.OrderInfo` answers for that address (`usePanelPage`), through the one transport seam
 * (services/serviceWorkerTransport.tsx), so a story hands it `createRouterTransport` over the same routes.
 */
export function SidePanelForTab({ url }: { url: string | undefined }) {
  const page = usePanelPage(url);

  return <SidePanel page={page} />;
}

function PanelMain({ page }: { page: PanelPage }) {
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
      <PanelBody page={page} />
    </Box>
  );
}

function PanelHeader({ settings, onOpen, onBack }: { settings: boolean; onOpen: () => void; onBack: () => void }) {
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
        <HStack gap="2" color="brand.solid" minW="0">
          <StorefrontMark size={20} />
          <Text fontSize="sm" fontWeight="bold" truncate>
            {t("swx:name")}
          </Text>
        </HStack>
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
