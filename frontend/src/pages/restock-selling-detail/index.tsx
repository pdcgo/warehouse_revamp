import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Heading, Icon, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import { rpcError } from "../../api/clients";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamDetail } from "../../features/teams/queries";
import { useRestockDoorPhotos, useRestockRequest } from "../../features/restock/queries";
import { courierCharge, shortfall } from "../../features/restock/summary";
import { RestockTimeline } from "../../features/restock/RestockTimeline";
import { SellingRestockActions } from "../../features/restock/SellingRestockActions";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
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
import { CourierChargeFacts, DeliveryFacts, PaymentFacts } from "../../features/restock/RestockFacts";
import { RestockNotes } from "../../features/restock/RestockNotes";
import { RestockTitleRow } from "../../features/restock/RestockTitleRow";
import { ReferencePills } from "../../components/chrome/CopyPill";
import { restockLabel } from "../../features/restock/restockLabel";
import { RestockTagsBox } from "../../features/restock/RestockTagsBox";
import { tagsOfRequest } from "../../features/restock/restockTags";
import { useRestockTags } from "../../features/restock/tagQueries";
import { type RestockSectionKey, restockSection, restockSectionDomId } from "../../features/restock/sections";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ProductsPanel } from "./components/ProductsPanel";
// Backlog #101 — a problem or lost restock's Resolusi (the-restock-resolutions-prototype-is-accepted).
import { ResolutionSection } from "../../features/restockResolution/ResolutionSection";
import { resolutionsOf, settlementOf, takesResolutions } from "../../features/restockResolution/resolutions";
import { RESTOCK_SELLING_DETAIL_PENDING } from "./pending";

// The page's sections in its own order (owner: *"kurasa selling juga sama, infonya di atas ongkir berarti"*,
// the-restock-page-leads-with-the-box): the box, then the info about it — the money, then Kiriman (2026-12-21).
// "tags" (#87) — under the money on the right, before the note below.
// "resolutions" (#101) — under the products, whose problem it settles; on a problem or lost restock only.
// "payment" over "delivery" (owner, 2026-12-21, the-selling-restock-puts-the-payment-over-the-delivery), and Ongkir COD
// between them (owner, 2026-12-21, the-ongkir-cod-sits-over-the-delivery).
const SELLING_ORDER: RestockSectionKey[] = ["products", "resolutions", "payment", "courier", "delivery", "tags", "note", "timeline"];

// A PHONE'S TABS — the warehouse page's shape (the-phones-warehouse-restock-is-in-tabs), its twin: the same sections, one
// shown at a time. Pembayaran is a tab of its own (owner, 2026-12-21, the-phones-payment-is-its-own-tab); Ongkir COD has
// none: it is Kiriman's FIRST fact, drawn as the others are (owner, 2026-12-21, the-phones-ongkir-cod-leads-the-delivery-tab).
const PHONE_FOLDED: RestockSectionKey[] = ["courier"];
const tabTestId = (key: RestockSectionKey) => `restock-detail-tab-${key}`;

// THE PRODUCTS CARD AT ITS NARROWEST — the warehouse page's rule (owner: *"A"*, the-delivery-card-stacks-when-the-page-is-
// narrow) applied to its twin, which had the same fault: the lines table's min-content, 779px on 503 counted in (the
// store under the supplier, the price, the line total, the broken and missing columns), plus the card's padding and border
// (50) → 830. Where the page area holds less than this + the gap + the side column's 20rem, Kiriman and the money go below
// the products. A column added to ProductsPanel widens it: measure again in the live story (`table.style.width =
// "min-content"` on `restock-detail-items`) and pin it in stories/Layout.stories.tsx.
const PRODUCTS_FLOOR_PX = 830;

function parseRequestId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// RestockSellingDetailPage — ONE RESTOCK AS THE SELLING TEAM SEES IT.
//
// The selling team raised it, paid for it, and is the only side that changes it: everything but the two acts at the
// warehouse door is theirs (the-warehouse-signs-and-accepts-the-team-does-the-rest). So the title row carries the
// status and the actions the status allows — Edit · Cancel · Mark Lost while ongoing, Edit Lines once arrived, nothing
// once it is a record (see SellingRestockActions for the matrix).
//
// THE PRODUCT PAGE'S SHAPE (owner: *"kalau menggunakan yang sesuai dengan produk detail … halaman jadi 1 dan tidak
// dipisah berdasarkan tab, di kiri itu cuma jadi navigasi saja"*, the-restock-detail-is-the-product-pages-shape):
//
//   ┌ Kiriman      ┐   ←  Order ID INV/2026/10/1001 ⧉  [Dalam Perjalanan]          [✎ Ubah] [⊘ Batalkan] [⊠ Hilang]
//   │ Pembayaran   │      Resi JNE0123456789 ⧉
//   │ Ongkir COD   │   ┌ Kiriman ────────────────────────────────────────┐
//   │ Produk       │   │ …                                                │
//   │ Catatan      │   ┌ Pembayaran …
//   └ Riwayat      ┘   …
//
// ONE PAGE OF SECTIONS, the left column only the navigation that scrolls to them (Section, SectionNav, useScrollSpy) —
// it was three tabs. The title row is the order id and the tracking number (RestockTitleRow); once it scrolls away the
// same row sticks, small. On a phone the section chips stick at the top and the actions are their icons, ⋯ past two.
export function RestockSellingDetailPage() {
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

  // A malformed id never reaches the server (the query is disabled for it), so its message comes from here.
  const error = id === 0n ? t("restock.detail.invalidId") : query.isError ? rpcError(query.error) : "";
  // THE TAB NAMES THE RESTOCK (the-browser-tab-names-the-page-and-its-record) — by what its title leads with, the order
  // id (restockLabel), once loaded; the section alone while it loads, fails or is not found.
  usePageTitle({ record: request && !query.isError ? restockLabel(request) : undefined });

  const warehouseId = request?.warehouseId ?? 0n;

  // TeamDetail is unscoped, so the destination warehouse's NAME is readable here. "Warehouse #3" is not a place.
  const warehouse = useTeamDetail({ teamId: warehouseId, enabled: warehouseId > 0n });

  // THE DOOR'S PHOTOS — the broken units' and the courier's slip, as the warehouse kept them at Terima
  // (the-detail-pages-show-the-broken-photo, the-detail-pages-show-the-slip-and-the-broken-rack). One read, only when
  // the restock kept one.
  const doorPhotos = useRestockDoorPhotos({ teamId, request });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────
  // The courier's charge is a section once there is one on the restock — Terima's, final, once accepted; before that, the
  // one the warehouse noted at Tandai Tiba, said as noted (the-courier-charge-is-noted-at-tiba-and-final-at-terima). An
  // uncounted box with none noted has no section: Terima may still enter one.
  const accepted = request?.status === RestockRequestStatus.ACCEPTED;
  const chargeNoted = request !== null && !accepted && courierCharge(request) > 0;
  // THE TAGS (backlog #87) — read and changed through the live RPCs (tagQueries.ts).
  const tagsApi = useRestockTags();
  // #101: the Resolusi section on a problem (Diterima with problem counts) or lost restock — settled ones included, which
  // keep taking rows (🔄 A); the settled mark from the restock's own read.
  const resolves = request !== null && takesResolutions(request);
  const settled = request !== null && settlementOf(request) !== undefined;
  const keys = SELLING_ORDER.filter(
    (key) => (key !== "courier" || accepted || chargeNoted) && (key !== "resolutions" || resolves),
  );
  // The phone's tab — the box first, as the page leads with it.
  const [tab, setTab] = useState<RestockSectionKey>(SELLING_ORDER[0]!);
  // EACH TIMELINE'S DATE ORDER — the newest first until its toggle turns it over (owner, 2026-12-21).
  const [resolutionOrder, setResolutionOrder] = useState<DateOrder>("newest");
  const [noteOrder, setNoteOrder] = useState<DateOrder>("newest");
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  // The info and money column only where the PAGE AREA holds it beside the products (the-delivery-card-stacks-when-the-
  // page-is-narrow) — measured on the main column before the first paint, never the viewport's `xl`, which ignores the
  // sidebar: at 1440 and 1600 with the sidebar open the products table scrolled sideways beside it.
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(request !== null, isMobile);
  // With the money beside the main column, scrolling lights only the main one — the side cards are short and sit high,
  // so they would win while the reader is halfway down the products; they light when clicked.
  const { active, scrollTo } = useScrollSpy(
    // A phone has one section on the page at a time: nothing to spy on.
    request !== null && !isMobile,
    stick.bar,
    keys,
    restockSectionDomId,
    wide ? keys.filter((key) => key !== "delivery" && key !== "payment" && key !== "courier" && key !== "tags") : undefined,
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

  // Missing units are a fact about the whole delivery, so they sit in the title row — the reader must not have to scroll
  // to learn it went wrong. 0 until accepted: an uncounted box is not short.
  const missing = shortfall(request);
  const warehouseName = warehouse.data?.name || t("restock.warehouseRef", { id: request.warehouseId.toString() });

  // ── THE TITLE ROW — back, the order id with the tracking number under it, the status, and the actions held to the right.
  // ONE builder, drawn twice: as the page's title, and as the sticky bar once that title has scrolled behind it. ─────────
  const titleRow = (stuck: boolean) => (
    <RestockTitleRow
      stuck={stuck}
      request={request}
      backLabel={t("restock.detail.back")}
      onBack={back}
      titleRef={stick.title}
      // One or two badges sit beside the title, a phone's too — its acts are at the foot (a-phone-titles-badges-sit-beside-it).
      badgesUnder={false}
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
          {/* #101 — marked settled by the selling team. */}
          {settled && (
            <Badge colorPalette="success" flexShrink={0} data-testid={stuck ? undefined : "restock-detail-settled"}>
              {t("restockResolution.settledBadge")}
            </Badge>
          )}
        </>
      }
      actions={
        // Labelled buttons on a desktop; on a phone their icons, ⋯ past two (a-phone-header-action-is-an-icon). The bar's
        // copy is always the compact one — the same actions, in small — its test ids suffixed `-sticky`, so a test finds
        // each of the page's once.
        // A phone's are at the foot of the screen, on the Produk tab (a-phone-pages-main-act-is-the-big-button-at-the-foot).
        isMobile ? null : stuck ? (
          <Box data-testid="restock-detail-sticky-actions">
            <SellingRestockActions
              request={request}
              teamId={teamId}
              variant="compact"
              idSuffix="-sticky"
            />
          </Box>
        ) : (
          <SellingRestockActions
            request={request}
            teamId={teamId}
            variant="buttons"
          />
        )
      }
    />
  );

  /**
   * A section, keyed by its entry in `sections.ts` — a card with its icon and title on a desktop; on a phone it lies on the
   * page with no card (a-phone-detail-pages-sections-are-not-cards): the tab's panel, or a part of one under its own small
   * title (`folded` — Pembayaran and Ongkir COD under Kiriman). Tag, Catatan and Riwayat keep a card, which they draw.
   */
  // `action` — at the right end of the section's title on a desktop; on a phone's tab, on a row of its own over the tab's
  // content, under the tabs (owner, 2026-12-21: the timelines' date order).
  const section = (key: RestockSectionKey, children: ReactNode, testId: string, marks?: ReactNode, action?: ReactNode) => {
    const entry = restockSection(key);

    if (isMobile) {
      const folded = PHONE_FOLDED.includes(key);

      return (
        <Flex
          key={key}
          id={restockSectionDomId(key)}
          role={folded ? undefined : "tabpanel"}
          aria-labelledby={folded ? undefined : tabTestId(key)}
          direction="column"
          gap="card"
          flex={folded ? undefined : "1"}
          minW="0"
          animationStyle={folded ? undefined : "swap"}
          data-testid={testId}
        >
          {folded && (
            <Flex align="center" gap="2" pt="card" borderTopWidth="1px" borderColor="border">
              <Icon as={entry.icon} boxSize="4" color="fg.muted" />
              <Heading size="sm">{t(entry.titleKey)}</Heading>
            </Flex>
          )}
          {action && <Flex justify="flex-end">{action}</Flex>}
          {children}
        </Flex>
      );
    }

    return (
      <Section id={restockSectionDomId(key)} icon={entry.icon} title={t(entry.titleKey)} marks={marks} action={action} testId={testId}>
        {children}
      </Section>
    );
  };

  // THE REFERENCES UNDER THE TITLE, OVER WHAT FOLLOWS (owner, 2026-12-21, a-detail-shows-its-references-as-pills) — pills,
  // never part of the heading nor of the sticky bar.
  const title = (
    <Stack gap="3" minW="0">
      {titleRow(false)}
      <ReferencePills
        orderId={request.invoiceRefId}
        resi={request.receipt}
        orderTestId="restock-detail-invoice"
        resiTestId="restock-detail-tracking"
      />
    </Stack>
  );
  const courierChargeFacts = (
    <CourierChargeFacts
      request={request}
      // Who owes it to whom — a desktop's line; a phone's Kiriman tab reads the charge alone (owner, 2026-12-21).
      owed={
        isMobile
          ? undefined
          : accepted
            ? t("restock.detail.courierChargeOwedBySelling", { warehouse: warehouseName })
            : t("restock.detail.courierChargeNotedBySelling", { warehouse: warehouseName })
      }
      slipUrl={doorPhotos.slip}
    />
  );
  const delivery = section(
    "delivery",
    <DeliveryFacts
      request={request}
      // The selling team opens its own label photo, as the file's owner.
      teamId={teamId}
      opensAs="owner"
      narrow={wide}
      // On a phone a list, each fact by its icon (the-phones-delivery-facts-are-a-list) — Ongkir COD the first of them.
      asList={isMobile}
      withCourierCharge={isMobile && (accepted || chargeNoted)}
      courierChargeFirst
      courierCharge={isMobile && courierChargeFacts}
      party={{ label: t("restock.detail.destination"), name: warehouseName, testId: "restock-detail-warehouse" }}
    />,
    "restock-detail-info",
  );
  const payment = section("payment", <PaymentFacts request={request} teamId={teamId} large={isMobile} />, "restock-detail-payment");
  // A section of its own on a desktop; on a phone Kiriman's first fact (above).
  const courier =
    !isMobile && (accepted || chargeNoted) && section("courier", courierChargeFacts, "restock-detail-courier-charge-card");
  const products = section(
    "products",
    <>
      <ProductsPanel request={request} teamId={teamId} brokenPhotos={doorPhotos.broken} />
      {isMobile && <SellingRestockActions request={request} teamId={teamId} variant="foot" />}
    </>,
    "restock-detail-products",
  );
  // THE RESTOCK'S TAGS (#87): one set, the warehouse's screen reads the same (custom-tags-are-shared-system-tags-are-the-
  // admins-and-the-apps). Under the money on the right where there is room, else before the note.
  // #101 — the resolution rows, Catat Resolusi and Tandai Selesai.
  const resolutions =
    resolves &&
    section(
      "resolutions",
      <ResolutionSection request={request} teamId={teamId} order={resolutionOrder} />,
      "restock-detail-resolutions-section",
      undefined,
      // Only once there is something to order.
      resolutionsOf(request).length > 1 && (
        <DateSortToggle order={resolutionOrder} onChange={setResolutionOrder} testId="restock-detail-resolutions-sort" />
      ),
    );
  const tags = section(
    "tags",
    <RestockTagsBox requestId={request.id} tags={tagsOfRequest(request)} api={tagsApi} fill={isMobile} atFoot={isMobile} />,
    "restock-detail-tags-section",
  );
  // THE NOTES, ONE TIMELINE (a-restocks-notes-are-a-timeline-added-to-never-edited) — both teams' notes, the last added on
  // top; the selling team ADDS its own, badged Penjual by the server, and edits none.
  const note = section(
    "note",
    <RestockNotes request={request} teamId={teamId} fill={isMobile} atFoot={isMobile} order={noteOrder} />,
    "restock-detail-note-section",
    undefined,
    <DateSortToggle order={noteOrder} onChange={setNoteOrder} testId="restock-detail-note-sort" />,
  );
  // The timeline draws no card of its own inside its section (never a card inside a card); it keeps `restock-detail-timeline`.
  // THE SYSTEM'S VOICE (the-notes-are-one-per-writer) — every move, who and when, and under an edit what it changed
  // (edits-are-in-the-same-trail): the purchase's too — this is the team that bought it.
  const trail = <RestockTimeline request={request} bare teamId={teamId} purchase order={trailOrder} />;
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
    undefined,
    <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="restock-detail-timeline-sort" />,
  );

  // ON A PHONE THE SECTIONS ARE TABS, as the warehouse's page (the-phones-warehouse-restock-is-in-tabs): the title, the
  // pills, then the one picked, filling the screen; no section chips stick (a-phone-detail-page-has-no-section-chips), and
  // the acts are at the foot of the Produk tab.
  if (isMobile) {
    const panels: Partial<Record<RestockSectionKey, ReactNode>> = {
      products,
      resolutions,
      payment,
      delivery,
      tags,
      note,
      timeline,
    };
    const tabs = navSections.filter((entry) => !PHONE_FOLDED.includes(entry.key));
    const shown = tabs.some((entry) => entry.key === tab) ? tab : tabs[0]!.key;

    return (
      // ⚠ The strip stands OUTSIDE the spaced stack: it has no height, but a gap would still be counted under it.
      <Flex
        {...FILLS_PHONE}
        direction="column"
        flex="1"
        minW="0"
        layerStyle="phoneText"
        animationStyle="enter"
        data-testid="restock-detail-page"
      >
        <ProductStickyStrip prefix="restock-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile>
          {titleRow(true)}
        </ProductStickyStrip>
        <Stack gap="section" flex="1" minW="0">
          <NotImplementedSummary list={RESTOCK_SELLING_DETAIL_PENDING} />
          {title}
          <SectionNav
            compact
            wrap
            select
            sections={tabs}
            ariaLabel={t("restock.detail.navLabel")}
            active={shown}
            onSelect={setTab}
            testIdOf={tabTestId}
          />
          {panels[shown]}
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
      {/* What is not real yet — nothing now: its one entry, the check a cancel warned of, went when a cancel became just a
          cancel (2026-12-09, a-restock-cancel-warns-it-will-be-checked's 🔄). An empty list draws no strip; the mount
          stays so the next part built ahead of the system is one entry in ./pending.ts. */}
      <NotImplementedSummary list={RESTOCK_SELLING_DETAIL_PENDING} />

      {/* THE STICKY STRIP — the title bar, drawn over the page once the title has gone behind it. The strip has no height:
          the bar overlays, nothing moves. */}
      <ProductStickyStrip prefix="restock-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={false}>
        {titleRow(true)}
      </ProductStickyStrip>

      {/* THE NAVIGATION, THEN THE SECTIONS. ⚠ `minmax(0, 1fr)` so a wide table scrolls in its own box instead of pushing
          the column, and `alignItems="start"` so the nav's cell can stick. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav sections={navSections} ariaLabel={t("restock.detail.navLabel")} active={active} onSelect={scrollTo} />
        </Box>

        {/* THE MONEY ON THE RIGHT, SMALL (owner: *"pembayaran terlalu kurang desainnya buat lebih kecil saja taruh kanan"*,
            payment-is-a-receipt-on-the-right) — Pembayaran, and Ongkir COD under it once there is one, a 20rem column beside the
            main one where the page area has room for both (the-delivery-card-stacks-when-the-page-is-narrow); below the
            products otherwise, in the nav's order. A JS branch, so no card exists twice. ⚠ ONE TREE FOR BOTH: the sidebar
            opening or closing flips the layout, and only the info cards move — the products, the note being typed and the
            trail keep their slots. This Stack is what is measured: its width is the room for both columns. */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {title}
          <Grid templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
            <Stack gap="section" minW="0">
              {products}
              {resolutions}
              {!wide && payment}
              {!wide && courier}
              {!wide && delivery}
              {!wide && tags}
              {note}
              {timeline}
            </Stack>
            {/* The info on the right — the money over Kiriman (the-selling-restock-puts-the-payment-over-the-delivery). */}
            {wide && (
              <Stack gap="section" minW="0">
                {payment}
                {courier}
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
