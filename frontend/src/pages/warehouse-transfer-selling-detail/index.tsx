import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, HandCoins, History, NotebookText, Package, Truck, Wallet } from "lucide-react";

import { rpcError } from "../../api/clients";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useWarehouseTransfer } from "../../features/warehouseTransfer/queries";
import { TRANSFER_PATH, brokenOf, missingOf, parseTransferId } from "../../features/warehouseTransfer/summary";
import { SellingTransferActions } from "../../features/warehouseTransfer/SellingTransferActions";
import { TransferTimeline } from "../../features/warehouseTransfer/TransferTimeline";
import { TransferCourierCharge, TransferDeliveryFacts } from "../../features/warehouseTransfer/TransferDeliveryFacts";
import { TransferLinesPanel } from "../../features/warehouseTransfer/TransferLinesPanel";
import { TransferShippingFacts } from "../../features/warehouseTransfer/TransferShippingFacts";
import { TransferTitleRow } from "../../features/warehouseTransfer/TransferTitleRow";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { ReferencePills } from "../../components/chrome/CopyPill";
import { Section, SectionEmpty } from "../../components/chrome/DetailSection";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { NoteAlert } from "../../components/feedback/NoteAlert";
import { FILLS_PHONE, useHoldsPhoneFoot, useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";

type SectionKey = "products" | "shipping" | "cod" | "delivery" | "note" | "timeline";

// The page's sections, in order — the box first, then the info about it: the shipping the team pays, the courier's charge
// it owes B (Ongkir COD, once accepted), then where it is going; the team's own note, then how it got there. The selling
// restock page's order (the-restock-page-leads-with-the-box, the-selling-restock-puts-the-payment-over-the-delivery,
// the-ongkir-cod-sits-over-the-delivery).
const SECTIONS: { key: SectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "products", titleKey: "warehouseTransfer.detail.products", icon: Package },
  { key: "shipping", titleKey: "warehouseTransfer.detail.shipping", icon: Wallet },
  { key: "cod", titleKey: "restock.detail.section.courier", icon: HandCoins },
  { key: "delivery", titleKey: "warehouseTransfer.detail.delivery", icon: Truck },
  { key: "note", titleKey: "warehouseTransfer.detail.note", icon: NotebookText },
  { key: "timeline", titleKey: "warehouseTransfer.detail.timeline", icon: History },
];
// With the info column beside the products, scrolling lights only the main column's sections — the side cards are short
// and sit high; they light when clicked.
const SIDE_KEYS: SectionKey[] = ["shipping", "cod", "delivery"];
const domId = (key: SectionKey) => `transfer-section-${key}`;
const tabTestId = (key: SectionKey) => `transfer-detail-tab-${key}`;

// The products card at its narrowest — the selling restock page's figure, a table with the same columns (the counted
// ones, then the price and the line's total). Where the page area holds less than this and the info column, Ongkir and
// Pengiriman go under the products.
const PRODUCTS_FLOOR_PX = 830;

// WarehouseTransferSellingDetailPage — one transfer as its OWNER reads it, in the selling restock page's shape:
//
//   ┌ Produk      ┐  ←  Transfer #603  [Dikirim]                       [▣ Ubah Biaya] [⊠ Tandai Hilang]
//   │ Ongkir      │     Resi JNE7788990011 ⧉
//   │ Ongkir COD  │  ┌ Produk ── the cards, the lines with their value ─┐  ┌ Ongkir ── the figure · Dibayar dari ┐
//   │ Pengiriman  │  ┌ Catatan ── the team's own note ──────────────────┐  ┌ Ongkir COD ── what B paid, once in  ┐
//   │ Catatan     │  ┌ Riwayat ─────────────────────────────────────────┐  ┌ Pengiriman ── Dari · Ke · Kurir …   ┐
//   └ Riwayat     ┘
//
// Ongkir COD is the courier's charge at B's door, which the team owes B — a section once accepted, as the restock page's
// (the-ongkir-cod-sits-over-the-delivery); Tandai Tiba notes none on a transfer, so before accept there is none to show.
// On a phone the sections are tabs, one shown at a time: Ongkir has none, it is Pengiriman's FIRST fact, as a restock's
// Ongkir COD (the-phones-ongkir-cod-leads-the-delivery-tab), and Ongkir COD follows it there; the note is read on Produk
// over the lines, and the team's acts at
// the foot of Produk (a-phone-pages-main-act-is-the-big-button-at-the-foot) — each opening as a drawer. The warehouses'
// acts never appear here: processing, shipping, signing and accepting are theirs.
export function WarehouseTransferSellingDetailPage() {
  const { t } = useTranslation();
  const { transferId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const isMobile = useIsMobile();

  const id = parseTransferId(transferId);
  const teamId = current?.teamId;
  const query = useWarehouseTransfer({ teamId, transferId: id });
  const transfer = query.data ?? null;
  const loading = query.isPending && id !== 0n;
  const error = id === 0n ? t("warehouseTransfer.detail.invalidId") : query.isError ? rpcError(query.error) : "";
  const teams = useTeamsByIds({ ids: transfer ? [transfer.fromWarehouseId, transfer.toWarehouseId] : [] });
  // THE TAB NAMES THE TRANSFER (the-browser-tab-names-the-page-and-its-record) — its number, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found.
  usePageTitle({ record: transfer && !query.isError ? `#${transfer.id.toString()}` : undefined });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────
  const [tab, setTab] = useState<SectionKey>("products");
  // The trail's date order — the newest first until its toggle turns it over (owner, 2026-12-21).
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(transfer !== null, isMobile);
  // The courier's charge at B's door is entered at accept — a section from then on.
  const accepted = transfer?.status === S.ACCEPTED;
  // A phone has no Catatan tab (the note is on Produk), no Ongkir tab (it leads Pengiriman) and no Ongkir COD tab (it
  // follows Ongkir there).
  const keys = SECTIONS.map((section) => section.key).filter(
    (key) =>
      (!isMobile || (key !== "note" && key !== "shipping" && key !== "cod")) && (key !== "cod" || accepted),
  );
  const { active, scrollTo } = useScrollSpy(
    // A phone has one section on the page at a time: nothing to spy on.
    transfer !== null && !isMobile,
    stick.bar,
    keys,
    domId,
    wide ? keys.filter((key) => !SIDE_KEYS.includes(key)) : undefined,
  );

  const back = () => navigate(TRANSFER_PATH);

  if (!current) {
    return <Text color="fg.muted">{t("warehouseTransfer.selectTeam")}</Text>;
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (loading) {
    return <ListSkeleton heading rows={3} testId="transfer-detail-loading" />;
  }

  if (error || !transfer || teamId === undefined) {
    return (
      <Stack gap="section">
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="transfer-detail-back" onClick={back}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("warehouseTransfer.detail.back")}
        </Button>
        <Text color="error.fg" data-testid="transfer-detail-error">
          {error || t("warehouseTransfer.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  const nameOf = (of: bigint) =>
    teams.data?.[of.toString()]?.name || t("warehouseTransfer.warehouseRef", { id: of.toString() });

  // What the count found wrong is the team's loss, so it sits in the title row — 0 until accepted.
  const missing = accepted ? transfer.items.reduce((sum, item) => sum + missingOf(item), 0n) : 0n;
  const broken = accepted ? transfer.items.reduce((sum, item) => sum + brokenOf(item), 0n) : 0n;

  // ── THE TITLE ROW — back, the number, the status and what the count found, the team's acts held right. ONE builder,
  // drawn twice: as the page's title, and as the sticky bar once that title has scrolled behind it. ────────────────────
  const titleRow = (stuck: boolean) => (
    <TransferTitleRow
      stuck={stuck}
      transfer={transfer}
      onBack={back}
      titleRef={stick.title}
      // One or two badges sit beside the title, a phone's too (a-phone-titles-badges-sit-beside-it); more go under it.
      badgesUnder={isMobile && missing > 0n && broken > 0n}
      badges={
        <>
          <Box flexShrink={0} data-testid={stuck ? undefined : "transfer-detail-status"}>
            <WarehouseTransferStatusBadge status={transfer.status} />
          </Box>
          {missing > 0n && (
            <Badge colorPalette="warning" flexShrink={0} data-testid={stuck ? undefined : "transfer-detail-missing"}>
              {t("restock.table.missingBadge", { count: Number(missing) })}
            </Badge>
          )}
          {broken > 0n && (
            <Badge colorPalette="warning" flexShrink={0} data-testid={stuck ? undefined : "transfer-detail-broken"}>
              {t("restock.tags.brokenBadge", { count: Number(broken) })}
            </Badge>
          )}
        </>
      }
      actions={
        // Labelled buttons on a desktop, their icons in the bar — its test ids suffixed `-sticky`, so a test finds each of
        // the page's once. A phone's are at the foot of the screen, on the Produk tab.
        isMobile ? null : stuck ? (
          <Box data-testid="transfer-detail-sticky-actions">
            <SellingTransferActions transfer={transfer} teamId={teamId} variant="compact" idSuffix="-sticky" />
          </Box>
        ) : (
          <SellingTransferActions transfer={transfer} teamId={teamId} variant="buttons" />
        )
      }
    />
  );

  // THE REFERENCES UNDER THE TITLE, OVER WHAT FOLLOWS (a-detail-shows-its-references-as-pills) — the resi, once shipped.
  const title = (
    <Stack gap="3" minW="0">
      {titleRow(false)}
      <ReferencePills resi={transfer.receipt} resiTestId="transfer-detail-tracking" />
    </Stack>
  );

  const trail = <TransferTimeline transfer={transfer} bare order={trailOrder} />;
  const trailSort = <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="transfer-detail-timeline-sort" />;
  const content: Record<SectionKey, ReactNode> = {
    products: (
      <TransferLinesPanel
        transfer={transfer}
        teamId={teamId}
        // The pick list is warehouse A's job; the team reads the goods and their value.
        showPicks={false}
        showPrices
        // ON A PHONE THE TEAM'S NOTE IS READ HERE, under the summary and over the lines — one note nobody adds to needs no
        // tab of its own (a-single-note-is-a-grey-alert-over-the-lines).
        underStats={
          isMobile && transfer.note ? (
            <NoteAlert title={t("warehouseTransfer.detail.note")} testId="transfer-detail-note">
              {transfer.note}
            </NoteAlert>
          ) : undefined
        }
      />
    ),
    shipping: <TransferShippingFacts transfer={transfer} teamId={teamId} />,
    // What the team owes B for the courier at its door, and that B paid it — the restock page's Ongkir COD words.
    cod: (
      <Box data-testid="transfer-detail-on-site">
        <TransferCourierCharge
          transfer={transfer}
          owed={t("restock.detail.courierChargeOwedBySelling", { warehouse: nameOf(transfer.toWarehouseId) })}
        />
      </Box>
    ),
    delivery: (
      <TransferDeliveryFacts
        transfer={transfer}
        teamId={teamId}
        side="owner"
        fromName={nameOf(transfer.fromWarehouseId)}
        toName={nameOf(transfer.toWarehouseId)}
        narrow={wide}
        asList={isMobile}
        shipping={isMobile}
      />
    ),
    // The team's own note, a section of its own — read whole; none says so.
    note: transfer.note ? (
      <Text whiteSpace="pre-wrap" wordBreak="break-word" data-testid="transfer-detail-note-text">
        {transfer.note}
      </Text>
    ) : (
      <SectionEmpty>{t("warehouseTransfer.detail.noOwnNote")}</SectionEmpty>
    ),
    timeline: trail,
  };
  const navSections = SECTIONS.filter(({ key }) => keys.includes(key)).map(({ key, titleKey, icon }) => ({
    key,
    label: t(titleKey),
    icon,
  }));

  const strip = (
    <ProductStickyStrip
      prefix="transfer-detail"
      stripRef={stick.strip}
      barRef={stick.bar}
      shown={stick.past}
      isMobile={isMobile}
    >
      {titleRow(true)}
    </ProductStickyStrip>
  );

  // ON A PHONE THE SECTIONS ARE TABS — the title, the pills, then the one picked. Produk and Pengiriman lie on the page (a-phone-detail-pages-sections-are-not-cards); Riwayat is in a card.
  if (isMobile) {
    return (
      // ⚠ The strip stands OUTSIDE the spaced stack: it has no height, but a gap would still be counted under it.
      <Flex
        {...FILLS_PHONE}
        direction="column"
        flex="1"
        minW="0"
        layerStyle="phoneText"
        animationStyle="enter"
        data-testid="transfer-detail-page"
      >
        {strip}
        <Stack gap="section" flex="1" minW="0">
          {title}
          <SectionNav
            compact
            wrap
            select
            sections={navSections}
            ariaLabel={t("warehouseTransfer.detail.navLabel")}
            active={tab}
            onSelect={setTab}
            testIdOf={tabTestId}
          />
          <Box
            key={tab}
            id={domId(tab)}
            role="tabpanel"
            aria-labelledby={tabTestId(tab)}
            minW="0"
            animationStyle="swap"
            data-testid={`transfer-detail-${tab}`}
          >
            {/* THE DATE ORDER over the tab's card, under the tabs (owner, 2026-12-21). */}
            {tab === "timeline" && (
              <Flex justify="flex-end" pb="card">
                {trailSort}
              </Flex>
            )}
            {tab === "timeline" ? (
              <Card.Root>
                <Card.Body>{content[tab]}</Card.Body>
              </Card.Root>
            ) : (
              content[tab]
            )}
          </Box>
          {tab === "products" && <SellingTransferActions transfer={transfer} teamId={teamId} variant="foot" />}
        </Stack>
      </Flex>
    );
  }

  const section = (key: SectionKey) => {
    const { titleKey, icon } = SECTIONS.find((entry) => entry.key === key)!;

    return (
      <Section
        id={domId(key)}
        icon={icon}
        title={t(titleKey)}
        action={key === "timeline" ? trailSort : undefined}
        testId={`transfer-detail-${key}`}
      >
        {content[key]}
      </Section>
    );
  };

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="transfer-detail-page"
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {strip}

      {/* THE NAVIGATION, THEN THE SECTIONS. ⚠ `minmax(0, 1fr)` so the wide table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav
            sections={navSections}
            ariaLabel={t("warehouseTransfer.detail.navLabel")}
            active={active}
            onSelect={scrollTo}
          />
        </Box>

        {/* THE INFO ON THE RIGHT, SMALL — Ongkir, then Ongkir COD once accepted, over Pengiriman, a column beside the
            products where the page area has room for both; under the products otherwise, in the nav's order. A JS
            branch, so no card exists twice. This Stack is what is measured: its width is the room for both columns. */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {title}
          <Grid
            templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"}
            gap="section"
            alignItems="start"
            minW="0"
          >
            <Stack gap="section" minW="0">
              {section("products")}
              {!wide && section("shipping")}
              {!wide && accepted && section("cod")}
              {!wide && section("delivery")}
              {section("note")}
              {section("timeline")}
            </Stack>
            {wide && (
              <Stack gap="section" minW="0">
                {section("shipping")}
                {accepted && section("cod")}
                {section("delivery")}
              </Stack>
            )}
          </Grid>
        </Stack>
      </Grid>
    </Stack>
  );
}
