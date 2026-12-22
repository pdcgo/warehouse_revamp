import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, History, Package, Truck, NotebookText } from "lucide-react";

import { rpcError } from "../../api/clients";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useWarehouseTransfer } from "../../features/warehouseTransfer/queries";
import {
  TRANSFER_LIST_PATH,
  brokenOf,
  directionFor,
  missingOf,
  parseTransferId,
} from "../../features/warehouseTransfer/summary";
import { WarehouseTransferActions } from "../../features/warehouseTransfer/WarehouseTransferActions";
import { TransferTimeline } from "../../features/warehouseTransfer/TransferTimeline";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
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
import { TransferDeliveryFacts } from "../../features/warehouseTransfer/TransferDeliveryFacts";
import { TransferLinesPanel } from "../../features/warehouseTransfer/TransferLinesPanel";
import { TransferTitleRow } from "../../features/warehouseTransfer/TransferTitleRow";
import { ReferencePills } from "../../components/chrome/CopyPill";

type SectionKey = "products" | "delivery" | "note" | "timeline";

// The page's sections, in order — the box first, then where it is going, the selling team's note, then how it got there.
const SECTIONS: { key: SectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "products", titleKey: "warehouseTransfer.detail.products", icon: Package },
  { key: "delivery", titleKey: "warehouseTransfer.detail.delivery", icon: Truck },
  { key: "note", titleKey: "warehouseTransfer.detail.note", icon: NotebookText },
  { key: "timeline", titleKey: "warehouseTransfer.detail.timeline", icon: History },
];
const KEYS = SECTIONS.map((section) => section.key);
const MAIN_KEYS = KEYS.filter((key) => key !== "delivery");
const domId = (key: SectionKey) => `transfer-section-${key}`;
const tabTestId = (key: SectionKey) => `transfer-detail-tab-${key}`;

// The products card at its narrowest — the restock page's figure (the same columns). Where the page area holds less than
// this and Pengiriman's column, Pengiriman goes under the products.
const PRODUCTS_FLOOR_PX = 582;

// WarehouseTransferWarehouseDetailPage — one transfer as a WAREHOUSE reads it, in the warehouse's restock page's shape:
//
//   ┌ Produk      ┐  ←  Transfer #603  [Dikirim] [↓ Masuk]                       [⊡ Tandai Tiba] [✓ Terima]
//   │ Pengiriman  │     Resi JNE7788990011 ⧉
//   │ Catatan     │  ┌ Produk ── the cards, the lines ───────────┐  ┌ Pengiriman ── Dari · Pemilik · Kurir … ┐
//   └ Riwayat     ┘  ┌ Catatan ── the selling team's note ───────┐
//                    ┌ Riwayat ──────────────────────────────────┐
//
// On a phone the sections are tabs, one shown at a time. WHICH WAREHOUSE READS IT decides what it shows:
//
//   A (outgoing) — the PICK LIST: per product, the racks the system chose at create (fewest first). Shown until it
//                  ships; after that the goods are gone from A's racks.
//   B (incoming) — once accepted, where the good units went and what was broken or missing.
//
// No values for either: the goods are the selling team's. The header carries this side's next act (WarehouseTransferActions).
export function WarehouseTransferWarehouseDetailPage() {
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
  const teams = useTeamsByIds({
    ids: transfer ? [transfer.teamId, transfer.fromWarehouseId, transfer.toWarehouseId] : [],
  });
  // THE TAB NAMES THE TRANSFER (the-browser-tab-names-the-page-and-its-record) — its number, once loaded; the section alone
  // while it loads, fails or is not found.
  usePageTitle({ record: transfer && !query.isError ? `#${transfer.id.toString()}` : undefined });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────
  const [tab, setTab] = useState<SectionKey>("products");
  // The trail's date order — the newest first until its toggle turns it over (owner, 2026-12-21).
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(transfer !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    // A phone has one section on the page at a time: nothing to spy on.
    transfer !== null && !isMobile,
    stick.bar,
    KEYS,
    domId,
    wide ? MAIN_KEYS : undefined,
  );

  // Back to the tab it belongs to — Masuk for one coming here, Keluar otherwise
  // (the-warehouses-transfers-are-one-line-with-two-tabs).
  const back = () =>
    navigate(
      transfer && teamId !== undefined && directionFor(transfer, teamId) === "incoming"
        ? TRANSFER_LIST_PATH.incoming
        : TRANSFER_LIST_PATH.outgoing,
    );

  if (!current) {
    return <Text color="fg.muted">{t("warehouseTransfer.selectTeam")}</Text>;
  }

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

  const side = directionFor(transfer, teamId);
  const showPicks = side === "outgoing" && (transfer.status === S.CREATED || transfer.status === S.PROCESS);
  const nameOf = (of: bigint) =>
    teams.data?.[of.toString()]?.name || t("warehouseTransfer.warehouseRef", { id: of.toString() });

  const counted = transfer.status === S.ACCEPTED;
  const missing = counted ? transfer.items.reduce((sum, item) => sum + missingOf(item), 0n) : 0n;
  const broken = counted ? transfer.items.reduce((sum, item) => sum + brokenOf(item), 0n) : 0n;

  const titleRow = (stuck: boolean) => (
    <TransferTitleRow
      stuck={stuck}
      transfer={transfer}
      onBack={back}
      titleRef={stick.title}
      // One or two badges sit beside the title, a phone's too (a-phone-titles-badges-sit-beside-it); more go under it.
      badgesUnder={isMobile && missing + broken > 0n}
      badges={
        <>
          <Box flexShrink={0} data-testid={stuck ? undefined : "transfer-detail-status"}>
            <WarehouseTransferStatusBadge status={transfer.status} />
          </Box>
          <Badge variant="subtle" flexShrink={0} data-testid={stuck ? undefined : "transfer-detail-side"}>
            <Icon as={side === "outgoing" ? ArrowUpFromLine : ArrowDownToLine} boxSize="3" />
            {side === "outgoing" ? t("warehouseTransfer.direction.outgoing") : t("warehouseTransfer.direction.incoming")}
          </Badge>
          {missing > 0n && (
            <Badge colorPalette="warning" flexShrink={0}>
              {t("restock.table.missingBadge", { count: Number(missing) })}
            </Badge>
          )}
          {broken > 0n && (
            <Badge colorPalette="warning" flexShrink={0}>
              {t("restock.tags.brokenBadge", { count: Number(broken) })}
            </Badge>
          )}
        </>
      }
      actions={
        // Labelled buttons on a desktop, their icons in the bar. A phone's are at the foot of the screen, on the Produk
        // tab (a-phone-pages-main-act-is-the-big-button-at-the-foot).
        isMobile ? null : (
          <WarehouseTransferActions
            transfer={transfer}
            teamId={teamId}
            variant={stuck ? "compact" : "buttons"}
            idSuffix={stuck ? "-sticky" : ""}
          />
        )
      }
    />
  );

  const trail = <TransferTimeline transfer={transfer} bare order={trailOrder} />;
  const trailSort = <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="transfer-detail-timeline-sort" />;
  const content: Record<SectionKey, ReactNode> = {
    products: (
      <TransferLinesPanel
        transfer={transfer}
        teamId={teamId}
        showPicks={showPicks}
        // ON A PHONE THE SELLING TEAM'S NOTE IS READ HERE, under the summary and over the lines — one note nobody adds to
        // needs no tab of its own (a-single-note-is-a-grey-alert-over-the-lines).
        underStats={
          isMobile && transfer.note ? (
            <NoteAlert title={t("warehouseTransfer.detail.noteFromTeam")} testId="transfer-detail-note">
              {transfer.note}
            </NoteAlert>
          ) : undefined
        }
      />
    ),
    delivery: (
      <TransferDeliveryFacts
        transfer={transfer}
        teamId={teamId}
        // A warehouse's page reads only the transfers it sends or receives.
        side={side === "incoming" ? "incoming" : "outgoing"}
        fromName={nameOf(transfer.fromWarehouseId)}
        toName={nameOf(transfer.toWarehouseId)}
        ownerName={nameOf(transfer.teamId)}
        narrow={wide}
        asList={isMobile}
      />
    ),
    // The selling team's note, a section of its own — read whole; none says so.
    note: transfer.note ? (
      <Text whiteSpace="pre-wrap" wordBreak="break-word" data-testid="transfer-detail-note">
        {transfer.note}
      </Text>
    ) : (
      <SectionEmpty>{t("warehouseTransfer.detail.noNote")}</SectionEmpty>
    ),
    timeline: trail,
  };
  // A phone has no Catatan tab: the note is on Produk.
  const navSections = SECTIONS.filter(({ key }) => !(isMobile && key === "note")).map(({ key, titleKey, icon }) => ({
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

  // ON A PHONE THE SECTIONS ARE TABS — the title, the pills, then the one picked. Produk and Pengiriman lie on the page
  // (a-phone-detail-pages-sections-are-not-cards); Riwayat is in a card.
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
          <Stack gap="3" minW="0">
            {titleRow(false)}
            {/* The resi as a pill under the title (a-detail-shows-its-references-as-pills). */}
            <ReferencePills resi={transfer.receipt} resiTestId="transfer-detail-tracking" />
          </Stack>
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
            {tab === "timeline" || tab === "note" ? (
              <Card.Root>
                <Card.Body>{content[tab]}</Card.Body>
              </Card.Root>
            ) : (
              content[tab]
            )}
          </Box>
          {tab === "products" && <WarehouseTransferActions transfer={transfer} teamId={teamId} variant="foot" />}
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
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="transfer-detail-page"
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {strip}

      {/* ⚠ `minmax(0, 1fr)` so the wide table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav
            sections={navSections}
            ariaLabel={t("warehouseTransfer.detail.navLabel")}
            active={active}
            onSelect={scrollTo}
          />
        </Box>

        {/* The box on the left; Pengiriman beside it where the page area has room for both, under the products otherwise. */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          <Stack gap="3" minW="0">
            {titleRow(false)}
            {/* The resi as a pill under the title (a-detail-shows-its-references-as-pills). */}
            <ReferencePills resi={transfer.receipt} resiTestId="transfer-detail-tracking" />
          </Stack>
          <Grid
            templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"}
            gap="section"
            alignItems="start"
            minW="0"
          >
            <Stack gap="section" minW="0">
              {section("products")}
              {!wide && section("delivery")}
              {section("note")}
              {section("timeline")}
            </Stack>
            {wide && section("delivery")}
          </Grid>
        </Stack>
      </Grid>
    </Stack>
  );
}
