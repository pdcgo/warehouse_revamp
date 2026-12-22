import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Heading, Icon, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import { rpcError } from "../../api/clients";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamDetail } from "../../features/teams/queries";
import { useRestockDoorPhotos, useRestockRequest } from "../../features/restock/queries";
import { shortfall } from "../../features/restock/summary";
import { CourierChargeFacts, DeliveryFacts } from "../../features/restock/RestockFacts";
import { RestockNotes } from "../../features/restock/RestockNotes";
import { RestockTimeline } from "../../features/restock/RestockTimeline";
import { RestockTitleRow } from "../../features/restock/RestockTitleRow";
import { ReferencePills } from "../../components/chrome/CopyPill";
import { restockLabel } from "../../features/restock/restockLabel";
import { RestockTagsBox } from "../../features/restock/RestockTagsBox";
import { tagsOfRequest } from "../../features/restock/restockTags";
import { useRestockTags } from "../../features/restock/tagQueries";
import { WarehouseRestockActions } from "../../features/restock/WarehouseRestockActions";
import { type RestockSectionKey, restockSection, restockSectionDomId } from "../../features/restock/sections";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { Section } from "../../components/chrome/DetailSection";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { FILLS_PHONE, useHoldsPhoneFoot, useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { LinesCard } from "./components/LinesCard";

// The warehouse's sections, in its own order (the-restock-page-leads-with-the-box): the box, then the info about it.
// No Pembayaran (the-warehouse-reads-the-box-not-the-purchase).
// The Ongkir COD it paid is a fact in Kiriman, not a section (the-warehouse-sees-the-ongkir-it-paid).
// "tags" (#87) — under Kiriman on the right, before the note below.
const WAREHOUSE_ORDER: RestockSectionKey[] = ["products", "delivery", "tags", "note", "timeline"];

// A PHONE'S TABS (the-phones-warehouse-restock-is-in-tabs) — the same sections in the same order, one shown at a time, their
// text a little larger (a-phones-text-is-a-size-up).
const tabTestId = (key: RestockSectionKey) => `restock-detail-tab-${key}`;

// THE PRODUCTS CARD AT ITS NARROWEST (the-delivery-card-stacks-when-the-page-is-narrow) — the lines table's min-content,
// 532px on 503 counted in (its places; Rusak and Kurang are their counts alone, what went wrong with them a row under the
// line whose cards wrap — a-lines-problems-are-a-note-row-under-it; LinesCard holds no cell wider than its words must,
// backlog #48), plus the card's padding and border (50). It was 660 while a problem's worth and note sat in its cell, and
// 718 while that note showed 20 characters whole. Where the page area holds less than this + the gap + Kiriman's 20rem,
// Kiriman goes below the products. A column added to LinesCard widens it: measure again in the live story
// (`table.style.width = "min-content"` on `restock-detail-items`) and pin it in stories/Layout.stories.tsx.
const PRODUCTS_FLOOR_PX = 582;

function parseRequestId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// RestockWarehouseDetailPage — ONE DELIVERY AS THE RECEIVING WAREHOUSE SEES IT.
//
// The warehouse owns the two acts at its door (the-warehouse-signs-and-accepts-the-team-does-the-rest): it SIGNS for the
// box (ongoing → arrived, or a lost parcel that turned up, lost → arrived — a-late-lost-box-is-signed-for-as-arrived) and
// ACCEPTS it (ongoing or arrived → accepted). Those are the title row's actions, with Print Labels and Receipt once it is
// counted in. Everything else about the restock is the selling team's, and is only read here.
//
// THE SCREEN RULES, AND THE SELLING PAGE'S SHAPE (owner,
// the-warehouse-restock-detail-follows-the-screen-rules) — the two sides of one restock read alike:
//
//   ┌ Kiriman      ┐   ←  JNE0123456789 ⧉  [Dalam Perjalanan]                    [⊡ Tandai Tiba] [✓ Terima]
//   │ Kiriman      │   ┌ Produk ── the cards, the lines ──────────────────────┐   ┌ Kiriman ── Dari · Kurir ·   ┐
//   │              │                                                            │   Ongkir COD · Foto label · … ┘
//   │              │   ┌ Produk ── picture, the count, the places ─────────────┐
//   │ Produk       │   ┌ Catatan ── both teams' notes, one timeline, the last on top · add one ┐
//   │ Catatan      │   ┌ Riwayat                                                 ┐
//   └ Riwayat      ┘
//
// ONE PAGE OF SECTIONS, the nav on the left (Section, SectionNav, useScrollSpy); the title row sticks once it scrolls
// away. ON A PHONE THE SECTIONS ARE TABS (the-phones-warehouse-restock-is-in-tabs): pills under the title, one section
// shown at a time, the actions their icons, each line a block. The TITLE is the tracking number — what finds the box at
// the door — never the order id.
//
// NOT HERE: which account paid, the order id, the supplier, the goods' price and the restock's total
// (the-warehouse-reads-the-box-not-the-purchase). They are the selling team's purchase, and nothing at the door turns on
// them — and its accounts are not readable from the warehouse (FinancialAccountByIds is scoped to the owning team).
export function RestockWarehouseDetailPage() {
  const { t } = useTranslation();
  const { requestId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const isMobile = useIsMobile();

  const id = parseRequestId(requestId);
  const teamId = current?.teamId;

  const query = useRestockRequest({ teamId, requestId: id });

  const request = query.data ?? null;
  const loading = query.isPending && id !== 0n;

  const error = id === 0n ? t("restock.detail.invalidId") : query.isError ? rpcError(query.error) : "";
  // THE TAB NAMES THE RESTOCK (the-browser-tab-names-the-page-and-its-record) — by what its title leads with here, the
  // tracking number (restockLabel, no order id on the warehouse's page), once loaded; the section alone while it loads,
  // fails or is not found.
  usePageTitle({ record: request && !query.isError ? restockLabel(request, false) : undefined });

  const requestingTeamId = request?.requestingTeamId ?? 0n;

  // Who the goods are coming FROM. TeamDetail is unscoped, so the name resolves for either side.
  const requester = useTeamDetail({ teamId: requestingTeamId, enabled: requestingTeamId > 0n });

  // THE DOOR'S PHOTOS — the broken units' and the courier's slip, as this warehouse kept them at Terima
  // (the-detail-pages-show-the-broken-photo, the-detail-pages-show-the-slip-and-the-broken-rack). One read, only when
  // the restock kept one.
  const doorPhotos = useRestockDoorPhotos({ teamId, request });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────
  // NO PEMBAYARAN (owner, the-warehouse-reads-the-box-not-the-purchase) —
  // the goods' price and the restock's total are the selling team's purchase; the warehouse's own money is the courier's
  // charge it paid, a fact in Kiriman.
  // THE BOX FIRST (owner,
  // the-restock-page-leads-with-the-box) — what is in it leads, then where it came from; the nav follows that order.
  // THE TAGS (backlog #87) — read and changed through the live RPCs (tagQueries.ts).
  const tagsApi = useRestockTags();
  const keys = WAREHOUSE_ORDER;
  // The phone's tab — the box first, as the page leads with it.
  const [tab, setTab] = useState<RestockSectionKey>(WAREHOUSE_ORDER[0]!);
  // EACH TIMELINE'S DATE ORDER — the newest first until its toggle turns it over (owner, 2026-12-21).
  const [noteOrder, setNoteOrder] = useState<DateOrder>("newest");
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  // The info on the right only where the PAGE AREA holds it beside the products (owner,
  // the-delivery-card-stacks-when-the-page-is-narrow) — measured on the main column, never the viewport's `xl`, which
  // ignores the sidebar: at 1440 with the sidebar open the products would get 521px for a table of ≈660.
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(request !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    // A phone has one section on the page at a time: nothing to spy on.
    request !== null && !isMobile,
    stick.bar,
    keys,
    restockSectionDomId,
    wide ? keys.filter((key) => key !== "delivery" && key !== "tags") : undefined,
  );
  const navSections = keys.map((key) => {
    const entry = restockSection(key);
    return { key, label: t(entry.titleKey), icon: entry.icon };
  });

  const back = () => navigate("/inventories/restock");

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("restock.detail.title")}</Heading>
        <Text color="fg.muted" data-testid="restock-detail-no-team">
          {t("restock.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (loading) {
    return <ListSkeleton heading rows={3} testId="restock-detail-loading" />;
  }

  if (error || !request || teamId === undefined) {
    return (
      <Stack gap="section">
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="restock-detail-back" onClick={back}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("restock.detail.back")}
        </Button>
        <Text color="error.fg" data-testid="restock-detail-error">
          {error || t("restock.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  // Missing units are a fact about the whole delivery, so they sit in the title row. 0 until accepted.
  const missing = shortfall(request);
  const fromName = requester.data?.name || t("restock.teamRef", { id: request.requestingTeamId.toString() });

  // ── THE TITLE ROW — back, the tracking number, the status, and the acts at the door held to the right. ONE builder,
  // drawn twice: as the page's title, and as the sticky bar once that title has scrolled behind it. ───────────────────
  const titleRow = (stuck: boolean) => (
    <RestockTitleRow
      stuck={stuck}
      request={request}
      // One or two badges sit beside the title, a phone's too — its acts are at the foot now, so the row has the room
      // (a-phone-titles-badges-sit-beside-it); they wrap under it when the title is long.
      badgesUnder={false}
      backLabel={t("restock.detail.back")}
      onBack={back}
      titleRef={stick.title}
      badges={
        <>
          <Box flexShrink={0} data-testid={stuck ? undefined : "restock-detail-status"}>
            <RestockStatusBadge status={request.status} />
          </Box>
          {missing > 0n && (
            <Badge colorPalette="warning" flexShrink={0} data-testid={stuck ? undefined : "restock-detail-missing"}>
              {t("restock.detail.missingBadge", { count: Number(missing) })}
            </Badge>
          )}
        </>
      }
      actions={
        // Labelled buttons on a desktop; on a phone their icons (a-phone-header-action-is-an-icon). The bar's copy is
        // always the compact one, its test ids suffixed `-sticky`, so a test finds each of the page's once.
        // A phone's are at the foot of the screen, on the Produk tab (a-phone-pages-main-act-is-the-big-button-at-the-foot).
        isMobile ? null : stuck ? (
          <Box data-testid="restock-detail-sticky-actions">
            <WarehouseRestockActions request={request} teamId={teamId} variant="compact" idSuffix="-sticky" />
          </Box>
        ) : (
          <WarehouseRestockActions request={request} teamId={teamId} variant={isMobile ? "compact" : "buttons"} />
        )
      }
    />
  );

  /**
   * A section, keyed by its entry in `sections.ts` — a card with its icon and title on a desktop; on a phone the tab's
   * panel, with no title: the lit tab over it is its name. Produk and Kiriman lie on the page
   * (a-phone-detail-pages-sections-are-not-cards); Tag, Catatan and Riwayat are in a card, which the first two draw
   * themselves (`fill`) because their buttons stay outside it, at the foot — the panel is as tall as the screen leaves it.
   * `action` — at the right end of the section's title on a desktop; on a phone, on a row of its own over the tab's
   * content, under the tabs (owner, 2026-12-21: the timelines' date order).
   */
  const section = (key: RestockSectionKey, children: ReactNode, testId: string, action?: ReactNode) => {
    const entry = restockSection(key);

    if (isMobile) {
      return (
        <Flex
          key={key}
          id={restockSectionDomId(key)}
          role="tabpanel"
          aria-labelledby={tabTestId(key)}
          direction="column"
          flex="1"
          minW="0"
          animationStyle="swap"
          data-testid={testId}
        >
          {action && (
            <Flex justify="flex-end" pb="card">
              {action}
            </Flex>
          )}
          {children}
        </Flex>
      );
    }

    return (
      <Section id={restockSectionDomId(key)} icon={entry.icon} title={t(entry.titleKey)} action={action} testId={testId}>
        {children}
      </Section>
    );
  };

  // THE REFERENCES UNDER THE TITLE, OVER WHAT FOLLOWS (owner, 2026-12-21, a-detail-shows-its-references-as-pills) — pills,
  // never part of the heading nor of the sticky bar. The warehouse's: the resi alone — the order id is the selling team's purchase term.
  const title = (
    <Stack gap="3" minW="0">
      {titleRow(false)}
      <ReferencePills resi={request.receipt} resiTestId="restock-detail-tracking" />
    </Stack>
  );
  // KIRIMAN — what finds the box at the door: who sent it, the courier, THE ONGKIR THIS WAREHOUSE PAID — the charge at the
  // door, its note and slip, owed back by the selling team (owner, the-warehouse-sees-the-ongkir-it-paid) — the label's
  // photo, when. The tracking number is the title.
  // Before the box is counted it reads the charge noted at Tandai Tiba, if one was — noted, final at Terima
  // (the-courier-charge-is-noted-at-tiba-and-final-at-terima). SHORT (owner, 2026-12-17,
  // the-warehouse-detail-says-its-cod-short): none, at any status, is *Tidak ada* at `sm`; one is its figure, its note and
  // slip, and one short line — *Akan ditagih ke tim penjual* — noted or final alike.
  const delivery = section(
    "delivery",
    <DeliveryFacts
      request={request}
      // The photo is the selling team's document: the warehouse opens it through RestockReceiptPhoto, which checks the
      // restock is coming here (the-restocks-warehouse-opens-its-label-photo).
      teamId={teamId}
      opensAs="warehouse"
      narrow={wide}
      // On a phone a list, each fact by its icon (the-phones-delivery-facts-are-a-list).
      asList={isMobile}
      party={{ label: t("restock.detail.from"), name: fromName, testId: "restock-detail-from" }}
      withCourierCharge
      courierCharge={
        <CourierChargeFacts request={request} owed={t("restock.detail.courierChargeBilled")} slipUrl={doorPhotos.slip} />
      }
    />,
    "restock-detail-info",
  );
  const products = section(
    "products",
    <>
      <LinesCard request={request} brokenPhotos={doorPhotos.broken} />
      {isMobile && <WarehouseRestockActions request={request} teamId={teamId} variant="foot" />}
    </>,
    "restock-detail-products",
  );
  // THE RESTOCK'S TAGS (#87), the same set the selling team's screen shows, and the warehouse tags it too
  // (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps). Under Kiriman where there is room, else before the note.
  const tags = section(
    "tags",
    <RestockTagsBox requestId={request.id} tags={tagsOfRequest(request)} api={tagsApi} fill={isMobile} atFoot={isMobile} />,
    "restock-detail-tags-section",
  );
  // THE NOTES, ONE TIMELINE (a-restocks-notes-are-a-timeline-added-to-never-edited) — both teams' notes, the last added on
  // top; this warehouse ADDS its own, badged Gudang by the server, and edits none.
  const note = section(
    "note",
    <RestockNotes request={request} teamId={teamId} fill={isMobile} atFoot={isMobile} order={noteOrder} />,
    "restock-detail-note-section",
    <DateSortToggle order={noteOrder} onChange={setNoteOrder} testId="restock-detail-note-sort" />,
  );
  // The trail, and under an edit what it changed (edits-are-in-the-same-trail) — the box's side only: no price, total,
  // supplier, store, account, Order ID or shipping (the-warehouse-reads-the-box-not-the-purchase), so no `purchase`.
  const trail = <RestockTimeline request={request} bare teamId={teamId} order={trailOrder} />;
  const timeline = section(
    "timeline",
    isMobile ? (
      <Card.Root data-testid="restock-detail-timeline-card">
        <Card.Body>{trail}</Card.Body>
      </Card.Root>
    ) : (
      trail
    ),
    "restock-detail-timeline-section",
    <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="restock-detail-timeline-sort" />,
  );

  // ON A PHONE THE SECTIONS ARE TABS (the-phones-warehouse-restock-is-in-tabs) — the page held too much to scroll through:
  // the title, the pills (as many rows as they need), then the one picked, filling the screen over the tab bar.
  if (isMobile) {
    const panels: Partial<Record<RestockSectionKey, ReactNode>> = { products, delivery, tags, note, timeline };

    return (
      // ⚠ The strip stands OUTSIDE the spaced stack: it has no height without chips, but a gap would still be counted under
      // it and the title would begin lower than the page.
      <Flex
        {...FILLS_PHONE}
        direction="column"
        flex="1"
        minW="0"
        layerStyle="phoneText"
        animationStyle="enter"
        data-testid="restock-detail-page"
      >
        <ProductStickyStrip
          prefix="restock-detail"
          stripRef={stick.strip}
          barRef={stick.bar}
          shown={stick.past}
          isMobile
        >
          {titleRow(true)}
        </ProductStickyStrip>
        <Stack gap="section" flex="1" minW="0">
          {title}
          <SectionNav
            compact
            wrap
            select
            sections={navSections}
            ariaLabel={t("restock.detail.navLabel")}
            active={tab}
            onSelect={setTab}
            testIdOf={tabTestId}
          />
          {panels[tab]}
        </Stack>
      </Flex>
    );
  }

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="restock-detail-page"
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {/* THE STICKY STRIP — the title bar, drawn over the page once the title has gone behind it. */}
      <ProductStickyStrip
        prefix="restock-detail"
        stripRef={stick.strip}
        barRef={stick.bar}
        shown={stick.past}
        isMobile={false}
      >
        {titleRow(true)}
      </ProductStickyStrip>

      {/* THE NAVIGATION, THEN THE SECTIONS. ⚠ `minmax(0, 1fr)` so the wide table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav sections={navSections} ariaLabel={t("restock.detail.navLabel")} active={active} onSelect={scrollTo} />
        </Box>

        {/* THE BOX ON THE LEFT, THE INFO ON THE RIGHT (the-restock-page-leads-with-the-box) — Produk, Catatan, Riwayat
            in the main column; Kiriman, the Ongkir COD it paid among its facts, a 20rem column beside it where the page area
            has room for both (the-delivery-card-stacks-when-the-page-is-narrow); below the products, in the nav's order,
            otherwise. A JS branch, so no card exists twice. ⚠ ONE TREE FOR BOTH: the sidebar opening or closing flips the
            layout, and only Kiriman moves — the products, the note being typed and the trail keep their slots. This Stack
            is what is measured: its width is the room for both columns (`minmax(0, 1fr)`, never its content's). */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {title}
          <Grid templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
            <Stack gap="section" minW="0">
              {products}
              {!wide && delivery}
              {!wide && tags}
              {note}
              {timeline}
            </Stack>
            {wide && (
              <Stack gap="section" minW="0">
                {delivery}
                {tags}
              </Stack>
            )}
          </Grid>
        </Stack>
      </Grid>
    </Stack>
  );
}
