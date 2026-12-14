import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  DataList,
  Flex,
  Grid,
  HStack,
  Heading,
  Icon,
  Link,
  Stack,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, ExternalLink, Lock, LockOpen, Pencil } from "lucide-react";
import { rpcError } from "../../api/clients";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useReopenShop, useShop } from "../../features/shops/queries";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { MarketplaceBadge } from "../../components/badges/MarketplaceBadge";
import { CompactActions } from "../../components/chrome/CompactActions";
import { CopyText } from "../../components/chrome/CopyText";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { ShopFormDialog } from "../../features/shops/ShopFormDialog";
import { CloseShopDialog } from "../../features/shops/CloseShopDialog";
import { ShopStatusBadge } from "../../features/shops/ShopStatusBadge";
import { isShopClosed } from "../../features/shops/status";
import { shopUrlText } from "../../features/shops/storeLink";
import { formatUnixDate } from "../../lib/datetime";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { ShopActivityCard } from "./components/ShopActivityCard";
import { ShopUsersSection } from "./components/ShopUsersSection";
import { useShopGrants } from "./queries";
import {
  SHOP_LEFT_SECTIONS,
  SHOP_LEFT_SECTIONS_NO_ACTIVITY,
  SHOP_SECTIONS,
  SHOP_SECTION_KEYS,
  SHOP_SECTION_KEYS_NO_ACTIVITY,
  shopActivityRows,
  shopSectionCard,
  shopSectionDomId,
  shopSectionIcon,
} from "./sections";
import { WithdrawalAccountCard } from "./components/WithdrawalAccountCard";

function parseShopId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// ShopDetailPage is the dedicated detail route for a shop (#85) — a PAGE, not a dialog — scoped to the current selling
// team, reached by clicking a shop on ShopsPage.
//
// IT FOLLOWS THE SCREEN RULES (owner: *"untuk toko normalisasi dengan keputusan tampilanku sebelumnya"*,
// `the-shop-screens-follow-the-screen-rules`), the supplier page's shape:
//
//   ← Kembali ke Toko
//   Melati Official                                                     [✎ Ubah] [🔒 Tutup Toko]   ← one row; icons on a phone
//   ┌ nav ──────────┐ ┌ Detail Toko ─────────────────┐ ┌ Pengguna dengan Akses ──────────────────────┐  ← two panels from `lg`
//   │▌Detail Toko   │ │ Kode         MEL-SHP ⧉       │ │ [Ketik username anggota      ] [Tambah]     │
//   │ Akun Toko     │ │ Marketplace  [Shopee]        │ │ Ani Rahayu  @ani  [CS utama]           ⊖    │
//   │ Akses         │ │                              │ │ Budi Santoso @budi              ☆      ⊖    │
//   │ Aktivitas     │ │ Deskripsi    —               │ └─────────────────────────────────────────────┘
//   └───────────────┘ └──────────────────────────────┘
//                     ┌ Akun Toko ───────────────────┐   ← under the details; none → a link to the accounts
//                     │ [BCA] BCA Operasional [Buka ›]│
//                     └──────────────────────────────┘
//                     ┌ Aktivitas Toko ──────────────┐   ← shortcuts to the pages that narrow to this shop
//                     │ Pesanan            [Buka ›]  │
//                     └──────────────────────────────┘
//
// THE NAV ON THE LEFT IS THE ORDER PAGE'S (the-shop-page-has-the-order-pages-section-nav): SectionNav + useScrollSpy, a
// click scrolls its card under the top and the card blinks; on a phone it is chips under the title row, sticking to
// the top while the page scrolls. sections.ts is the one list the nav and the cards both read.
//
// The page's title is the shop's name — "Detail Toko" names the card of its facts, not the page. Close Shop is here
// too, as on the list, so a phone (whose list block opens the page) can reach it. There is no delete
// (a-shop-is-closed-never-deleted): Close Shop confirms and says what it does (CloseShopDialog), and a closed shop's page
// says so (the-close-shop-prototype-is-accepted):
//
//   ← Back to Shops
//   Melati Store [🔒 Closed]                                               [🔓 Reopen Shop]
//   ┌ ⓘ This shop is closed ────────────────────────────────────────────────────────────────┐
//   │ Closed on 3 Nov 2026. It takes no new orders or drafts. Its placed orders run to their │
//   │ end, its statements still import, and who has access can still change. …              │
//   └────────────────────────────────────────────────────────────────────────────────────────┘
//   Shop Details · Shop Account (no new link)       │ Users with Access — still editable
//
// No Edit on a closed shop (a-closed-shop-locks-all-but-its-grants); its access panel keeps working, so its last
// statements can still be imported. No new withdrawal account is linked to it (a-closed-shop-takes-no-new-account-link).
export function ShopDetailPage() {
  const { shopId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const id = parseShopId(shopId);

  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);

  const teamId = current?.teamId;

  const query = useShop({ teamId, shopId: id });
  // Who may work on it — the access panel's read, asked beside the shop's own (useShopGrants, #134).
  const grants = useShopGrants({ teamId, shopId: id });
  const reopenShop = useReopenShop();

  const shop = query.data ?? null;
  const closed = isShopClosed(shop);
  const loading = query.isPending && id !== 0n;

  // ── The section nav's own state (the-shop-page-has-the-order-pages-section-nav), before the early returns: hooks may
  // not be conditional. ───────────────────────────────────────────────────────────────────────────────────────────────
  // AKTIVITAS TOKO's rows — the pages this person's menu offers (nav.ts); none → no card and no nav item.
  const activityRows = useMemo(() => shopActivityRows(current?.teamType, current?.role), [current?.teamType, current?.role]);
  const hasActivity = activityRows.length > 0;
  const sectionKeys = hasActivity ? SHOP_SECTION_KEYS : SHOP_SECTION_KEYS_NO_ACTIVITY;
  // The two panels stand side by side from `lg`; then scrolling lights the LEFT panel's cards only (the access card's
  // top is level with Detail Toko's). `ssr: false` reads the screen on the first render, as the order page does.
  const sideBySide = useBreakpointValue({ base: false, lg: true }, { ssr: false }) ?? false;
  const leftKeys = hasActivity ? SHOP_LEFT_SECTIONS : SHOP_LEFT_SECTIONS_NO_ACTIVITY;

  // ON A PHONE THE CHIP STRIP STICKS TO THE TOP (⚠ *my spec*) — its height measured and published as
  // `--detail-header-h`, so a jump lands a card's title just under it, and the reading line sits below it. A desktop has
  // no sticky header here, so the line is a little under the top.
  const strip = useRef<HTMLDivElement>(null);
  const [stripHeight, setStripHeight] = useState(0);
  const ready = shop !== null;

  const { active, scrollTo } = useScrollSpy(ready, strip, sectionKeys, shopSectionDomId, sideBySide ? leftKeys : undefined);
  // The nav's items — the short labels, translated (each card keeps its full title).
  const navSections = useMemo(
    () =>
      SHOP_SECTIONS.filter((s) => sectionKeys.includes(s.key)).map((s) => ({ key: s.key, label: t(s.navKey), icon: s.icon })),
    [sectionKeys, t],
  );

  useEffect(() => {
    const el = strip.current;

    if (!el) {
      setStripHeight(0);
      return;
    }

    const measure = () => setStripHeight(el.getBoundingClientRect().height);
    const observer = new ResizeObserver(measure);

    measure();
    observer.observe(el);

    return () => observer.disconnect();
  }, [ready, isMobile]);

  // A malformed id in the URL is not a failed request — the query never runs for it (`enabled`), so its message is
  // produced here rather than by an error the server never saw.
  const error = id === 0n ? t("shops.detail.invalidId") : query.isError ? rpcError(query.error) : "";
  // THE TAB NAMES THE SHOP (the-browser-tab-names-the-page-and-its-record) — its name, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found.
  usePageTitle({ record: shop && !error ? shop.name : undefined });

  const back = (
    <Button
      size="xs"
      variant="ghost"
      alignSelf="flex-start"
      data-testid="shop-detail-back"
      onClick={() => navigate("/shops")}
    >
      <Icon as={ArrowLeft} boxSize="4" />
      {t("shops.detail.back")}
    </Button>
  );

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("shops.title")}</Heading>
        <Text color="fg.muted" data-testid="shop-detail-no-team">
          {t("shops.detail.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The page's shape while the shop loads, not a spinner on an empty page (motion-is-small-quick-and-shared).
  if (loading) {
    return <ListSkeleton heading rows={3} testId="shop-detail-loading" />;
  }

  if (error || !shop) {
    return (
      <Stack gap="section">
        {back}
        <Text color="error.fg" data-testid="shop-detail-error">
          {error || t("shops.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  // Reopen runs at once (not destructive); refused while an open shop holds the code, naming it.
  async function reopen() {
    if (!shop || teamId === undefined) return;

    try {
      await reopenShop.mutateAsync({ teamId, shopId: shop.id });
      toaster.create({ type: "success", title: t("shops.reopen.done", { name: shop.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("shops.reopen.failed"), description: rpcError(err) });
    }
  }

  // The header's actions: Edit · Close Shop on an open shop, Reopen Shop alone on a closed one. On a phone each is its
  // icon (a-phone-header-action-is-an-icon).
  function headerActions() {
    if (!canWrite(current)) return null;

    if (closed) {
      return isMobile ? (
        <CompactActions
          menuLabel={t("common.actions")}
          actions={[
            { id: "reopen", label: t("shops.reopen.title"), icon: LockOpen, primary: true, testId: "shop-detail-reopen", onClick: () => void reopen() },
          ]}
        />
      ) : (
        <Button
          size="xs"
          variant="outline"
          colorPalette="brand"
          flexShrink={0}
          loading={reopenShop.isPending}
          data-testid="shop-detail-reopen"
          onClick={() => void reopen()}
        >
          <Icon as={LockOpen} boxSize="4" />
          {t("shops.reopen.title")}
        </Button>
      );
    }

    // Close in Delete's place — there is no delete (a-shop-is-closed-never-deleted).
    const last = { id: "close", label: t("shops.close.title"), icon: Lock, testId: "shop-detail-close", onClick: () => setClosing(true) };

    return isMobile ? (
      <CompactActions
        menuLabel={t("common.actions")}
        actions={[
          { id: "edit", label: t("shops.detail.edit"), icon: Pencil, testId: "shop-detail-edit", onClick: () => setEditing(true) },
          { ...last, danger: true },
        ]}
      />
    ) : (
      <HStack gap="1.5" flexShrink={0}>
        <Button size="xs" variant="outline" data-testid="shop-detail-edit" onClick={() => setEditing(true)}>
          <Icon as={Pencil} boxSize="4" />
          {t("shops.detail.edit")}
        </Button>
        <Button size="xs" variant="outline" colorPalette="error" data-testid={last.testId} onClick={last.onClick}>
          <Icon as={last.icon} boxSize="4" />
          {last.label}
        </Button>
      </HStack>
    );
  }

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="shop-detail-page"
      style={{ ["--detail-header-h" as string]: `${stripHeight}px` }}
    >
      {back}

      {/* THE NAME AND ITS ACTIONS — one row; on a phone it stays one row, the actions their icons
          (the-phone-header-is-one-row, a-phone-header-action-is-an-icon). Its facts are the Detail Toko card under it. */}
      <Stack gap="1.5">
        <Flex align="center" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
          <HStack gap="2" flex="1 1 16rem" minW="0">
            {/* The name alone — the marketplace is in Detail Toko (owner: *"di atas tidak perlu marketplace"*). */}
            <Heading size="md" truncate={isMobile} minW="0" data-testid="shop-detail-name">
              {shop.name}
            </Heading>
            {/* The status sits on the header's one row (the-phone-header-is-one-row). */}
            {closed && <ShopStatusBadge testId="shop-detail-closed" />}
          </HStack>
          {headerActions()}
        </Flex>
      </Stack>

      {/* ON A PHONE THE NAVIGATION IS CHIPS UNDER THE TITLE ROW (the order page's `SectionNav compact`) — there is no left
          — and the strip STICKS to the top while the page scrolls (⚠ *my spec*). ⚠ Its background is opaque, or the
          cards scroll visibly through it. A JS branch: exactly one nav is mounted. */}
      {isMobile && (
        <Box ref={strip} position="sticky" top="0" zIndex={10} bg="bg" py="2" data-testid="shop-detail-nav-strip">
          <SectionNav
            compact
            sections={navSections}
            ariaLabel={t("shops.detail.nav.label")}
            active={active}
            onSelect={scrollTo}
          />
        </Box>
      )}

      {/* A CLOSED SHOP'S PAGE SAYS WHAT IT STILL DOES, under the title: the day it closed, what it refuses,
          what keeps working, what is locked (the closed-shop decisions). Reopen is the header's. */}
      {closed && (
        <Alert.Root status="info" data-testid="shop-closed-banner">
          <Alert.Indicator>
            <Icon as={Lock} />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t("shops.closedBanner.title")}</Alert.Title>
            <Alert.Description>
              {t("shops.closedBanner.since", { date: formatUnixDate(shop.closedAtUnix) })} {t("shops.closedBanner.body")}
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}

      {/* THE NAVIGATION, THEN THE PANELS (the-shop-page-has-the-order-pages-section-nav) — the order page's 13rem column on
          the left, sticky, beside the two panels; on a phone the chips above stand in for it.

          ⚠ `minmax(0, 1fr)`, NOT `1fr`, so a wide value scrolls in its own box rather than pushing the page; and
          `alignItems="start"`, or the nav's cell stretches to the panels' full height and `position: sticky` has nothing
          to stick within. */}
      <Grid templateColumns={isMobile ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"} gap="section" alignItems="start">
        {!isMobile && (
          <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
            <SectionNav sections={navSections} ariaLabel={t("shops.detail.nav.label")} active={active} onSelect={scrollTo} />
          </Box>
        )}

        {/* TWO PANELS, DETAIL AND ACCESS (owner: *"untuk toko taruh detail di atas"*, *"yang sekarang saja, tapi ui
            kurang"*, then *"space terlalu banyak, coba jadi 2 panel, detail dan akses"*) — side by side from `lg`, HALF
            AND HALF (*"detail terlalu kecil"* — at 2 : 3 it read as a footnote to the access panel); stacked, the detail
            first, below it. Each its own card, neither inside the other.

            THE LEFT PANEL is the shop's details, under them where its withdrawals land (owner: *"di bawah detail ada akun
            penarikan, jika tidak ada kasih link ke rekeningnya"*), and under that Aktivitas Toko; the right is who works on
            it. ⚠ ONE TREE, IN THE NAV'S ORDER — Detail Toko, Akun Toko, Akses, Aktivitas — so stacked (a phone) the
            cards run as the chips do, and from `lg` the grid PLACES them: the left three down column 1, the access card in
            column 2 spanning their rows. The last left row is `1fr`, so an access card taller than the left panel adds
            its height there (under Aktivitas Toko, which stays its own height) rather than gaps between the left cards.
            No card exists twice and none re-mounts when the window crosses `lg` (the picker keeps what is typed). */}
        <Grid
          templateColumns={{ base: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }}
          templateRows={{ base: "none", lg: hasActivity ? "auto auto 1fr" : "auto 1fr" }}
          gap="section"
          alignItems="start"
          minW="0"
          data-testid="shop-detail-panels"
        >
          {/* DETAIL TOKO — what the page already showed, as a label · value list (Chakra's DataList) at the body's own
              size: one line per fact, the description wrapping in its value. No primary CS here — the access panel beside
              it marks who it is (owner: *"di detail tidak perlu ada cs utama"*). */}
          <Card.Root
            {...shopSectionCard("details")}
            gridColumn={{ lg: "1" }}
            gridRow={{ lg: "1" }}
            minW="0"
            data-testid="shop-detail-info"
          >
            <Card.Header>
              <Card.Title display="flex" alignItems="center" gap="2">
                <Icon as={shopSectionIcon("details")} boxSize="5" color="fg.muted" />
                {t("shops.detail.title")}
              </Card.Title>
            </Card.Header>
            <Card.Body>
              <DataList.Root orientation="horizontal" size="md" gap="4">
                <DataList.Item data-testid="shop-detail-code">
                  <DataList.ItemLabel minW="7rem">{t("shops.detail.code")}</DataList.ItemLabel>
                  <DataList.ItemValue>
                    <CopyText value={shop.shopCode} />
                  </DataList.ItemValue>
                </DataList.Item>
                <DataList.Item data-testid="shop-detail-marketplace">
                  <DataList.ItemLabel minW="7rem">{t("shops.table.marketplace")}</DataList.ItemLabel>
                  <DataList.ItemValue>
                    <MarketplaceBadge marketplace={shop.marketplace} />
                  </DataList.ItemValue>
                </DataList.Item>
                {/* URL TOKO — the storefront's link (a-shop-has-an-optional-url): read without its https://, opening the
                    store in a new tab, and copied whole by the copy button beside it. None reads "—", as Deskripsi. */}
                <DataList.Item data-testid="shop-detail-url">
                  <DataList.ItemLabel minW="7rem">{t("shops.detail.url")}</DataList.ItemLabel>
                  {shop.url ? (
                    <DataList.ItemValue>
                      <HStack gap="1.5" align="center" minW="0">
                        <Link
                          href={shop.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          colorPalette="brand"
                          wordBreak="break-all"
                          gap="1"
                          data-testid="shop-detail-url-link"
                        >
                          {shopUrlText(shop.url)}
                          <Icon as={ExternalLink} boxSize="3.5" flexShrink={0} />
                        </Link>
                        <CopyText value={shop.url} display="" testId="shop-detail-url-copy" />
                      </HStack>
                    </DataList.ItemValue>
                  ) : (
                    <DataList.ItemValue color="fg.subtle">—</DataList.ItemValue>
                  )}
                </DataList.Item>
                <DataList.Item data-testid="shop-detail-description">
                  <DataList.ItemLabel minW="7rem">{t("shops.detail.description")}</DataList.ItemLabel>
                  {/* An absent value reads "—", never a blank. */}
                  <DataList.ItemValue whiteSpace="pre-wrap" color={shop.description ? undefined : "fg.subtle"}>
                    {shop.description || "—"}
                  </DataList.ItemValue>
                </DataList.Item>
              </DataList.Root>
            </Card.Body>
          </Card.Root>

          <Box gridColumn={{ lg: "1" }} gridRow={{ lg: "2" }} minW="0">
            <WithdrawalAccountCard teamId={current.teamId} shop={shop} closed={closed} />
          </Box>

          {/* WHO WORKS ON IT — the access panel; the section draws its own card. */}
          <Box gridColumn={{ lg: "2" }} gridRow={{ lg: "1 / -1" }} minW="0">
            <ShopUsersSection
              teamId={current.teamId}
              shopId={shop.id}
              primaryUserId={shop.primaryUserId}
              grants={grants}
              onChanged={() => void query.refetch()}
            />
          </Box>

          {/* AKTIVITAS TOKO — under Akun Toko, shortcuts to the pages that narrow to this shop; a closed shop keeps
              it (its orders and statements still exist). None of its pages on this person's menu → no card. */}
          {hasActivity && (
            <Box gridColumn={{ lg: "1" }} gridRow={{ lg: "3" }} minW="0">
              <ShopActivityCard shopId={shop.id} rows={activityRows} />
            </Box>
          )}
        </Grid>
      </Grid>

      {/* The close — it stays on the page, which then reads as closed. */}
      {!closed && (
        <CloseShopDialog teamId={current.teamId} shop={shop} open={closing} onOpenChange={setClosing} />
      )}

      {editing && (
        <ShopFormDialog
          shop={shop}
          open
          onOpenChange={(o) => {
            if (!o) setEditing(false);
          }}
        />
      )}
    </Stack>
  );
}
