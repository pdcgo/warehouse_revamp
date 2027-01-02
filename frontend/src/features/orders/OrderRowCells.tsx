import type { ReactNode } from "react";
import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Clock, Phone, UserRound } from "lucide-react";

import { ShopItem } from "../../components/entity/ShopItem";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { OrderCourierBadge } from "./OrderCourierBadge";
import { TeamItem } from "../../components/entity/TeamItem";
import { RootTeamBadge } from "../../components/entity/ActorName";
import type { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import {
  formatUnixDateTime,
  formatUnixDateTimeShort,
  formatUnixDateTimeShortHover,
  formatUnixRelative,
} from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import {
  formatMarginPct,
  orderMargin,
  orderMarginPct,
  orderSpend,
} from "./margin";
import type { Urgency } from "./deadline";
import { deadlineUrgency, hoursFromNow } from "./deadline";
import { CopyText } from "../../components/chrome/CopyText";
import { SearchMark } from "../../components/chrome/SearchMark";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { isFoundIn, isRecordNumber } from "../../lib/searchHit";
import { TrackingLink, useTrackingHref } from "../shipment/CourierTrackingLink";

// THE CELLS THE ORDER TABLE HAS NO SHARED COMPONENT FOR.
//
// TWO RULES FROM THE OWNER GOVERN EVERY ONE OF THEM (2026-09-28):
//
//   1. NO CELL IS MORE THAN TWO LINES. A three-line cell made the whole table read as dense, and one
//      row of the table should be one row of reading.
//   2. ONE CONTEXT PER CELL. Pairing is for ONE FACT READ TWICE, never for two questions — Toko and
//      Gudang were paired and that was wrong.
//
// ⚠ WHAT COUNTS AS "ONE FACT" IS THE OWNER'S CALL, AND IT MOVED THREE TIMES. The pairs now are:
//
//   `#109`                               alone, in its own column — it is not a pair
//   `LZ-4471955` / `Diproses`            the marketplace's name for the order, and where it has got to
//   `27 Sep 16:05` / `3 hari lagi`       the marketplace's clock: when they ordered, when it must ship
//   `Rp 258.000` / `Rp 92.720 · 35,9%`   what the platform paid, and what is left of it
//   `27 Sep 17:19` / `oleh Budi`         the creation: when we wrote it down, and who did
//
// The margin sits under TOTAL MP rather than under Beli because it is measured against that figure
// (`margin = harga MP − total beli`) — under Beli it looked like a share of the cost.
//
// ⚠ AN ABSENT FACT IN A ONE-LINE CELL RENDERS AN EM-DASH; an absent SECOND line renders nothing. A
// whole empty cell needs a mark or the column reads as broken; a missing half-cell is silence. A
// column of dashes down twenty rows is what trains people to stop reading a field.

/**
 * A quiet second line under a cell's headline. `title` is the whole line, for when the clamp cuts it. `lines`: how many
 * rows it may take before the clamp — 1, or 2 for a line written as two rows (#498's *Dibayar pembeli* / amount).
 */
function Under({
  children,
  testId,
  title,
  lines = 1,
}: {
  children: ReactNode;
  testId?: string;
  title?: string;
  lines?: 1 | 2;
}) {
  return (
    <Text fontSize="xs" color="fg.muted" lineClamp={lines} data-testid={testId} title={title}>
      {children}
    </Text>
  );
}

/** An em-dash for a one-line cell with nothing in it. */
/** A cell with nothing to say — the table's one "—", muted. */
export function Nothing({ testId }: { testId?: string }) {
  return (
    <Text color="fg.subtle" data-testid={testId}>
      —
    </Text>
  );
}

/**
 * AN ORDER WITH NO MARKETPLACE REFERENCE, as this list's row reads it — the em-dash, never a blank and never our own id:
 * only an order placed before the ref was required has none (an-order-ref-is-required-by-the-rpc). Exported for the
 * other lists that name an order by its ref — the settlement list (the-settlement-list-reads-each-orders-ref-and-shop) —
 * so such an order reads the same on each.
 */
export function OrderRefNone() {
  return <Nothing testId="order-ref-none" />;
}

/**
 * THE MARKETPLACE'S NAME FOR THE ORDER, and where it has got to.
 *
 * ⚠ THE STATUS LIVES HERE, not in a column of its own. It had one
 * briefly — the complaint that moved it out of the old `#id` cell was that the badges did not line up
 * down the page, and under the reference they do: this is line 2 on every row, whether or not line 1
 * has anything in it.
 *
 * ⚠ THE REFERENCE IS COPYABLE (owner). It is pasted into the platform's own dashboard, so it is carried
 * rather than read — see `CopyText`.
 *
 * "" renders an em-dash, not an empty `()`: only an order placed before the ref was required has none
 * (an-order-ref-is-required-by-the-rpc, `order.proto`).
 */
export function OrderRefCell({
  orderRefId,
  statusBadge,
}: {
  orderRefId: string;
  statusBadge?: ReactNode;
}) {
  const value = orderRefId.trim();

  return (
    <Stack gap="0.5" minW="0" align="start">
      {value === "" ? (
        <OrderRefNone />
      ) : (
        <CopyText value={value} testId="order-ref" />
      )}

      {statusBadge}
    </Stack>
  );
}

/**
 * THE COURIER'S TRACKING NUMBER — one line, and **every order has one**.
 *
 * ⚠ IT IS NOT ISSUED AT HANDOVER, which an earlier version assumed. The marketplace prints the label
 * when the order is confirmed, so the number exists while the parcel is still on the shelf — which is
 * why the owner's action table offers *Edit Resi* on `created` and `process`.
 *
 * ⚠ COPYABLE, and the reason is the strongest of any field here: this is what a buyer chasing a parcel
 * quotes, and retyping thirteen characters is how the wrong parcel gets chased.
 *
 * THE COURIER'S TRACKING PAGE (the-tracking-link-prototype-is-accepted, the seller's list ↗ included): with the order's
 * `channelId`, a ↗ after the copy action on the SAME line (one-context-per-column-and-never-three-lines) when the
 * courier has a link — read from the shared courier catalogue, so a row costs no request. Its click opens the courier's
 * page in a new tab and never the row's order. A courier with no link: the copyable resi alone, as before.
 */
export function ReceiptCell({ code, channelId }: { code?: string; channelId?: bigint }) {
  const value = (code ?? "").trim();
  const trackingHref = useTrackingHref(channelId, value);

  if (value === "") {
    return <Nothing testId="order-receipt-none" />;
  }

  if (trackingHref) {
    return (
      <Flex align="center" gap="1.5" wrap="nowrap">
        <CopyText value={value} mono testId="order-receipt" />
        <TrackingLink href={trackingHref} testId="order-receipt-track" />
      </Flex>
    );
  }

  return <CopyText value={value} mono testId="order-receipt" />;
}

/**
 * WHOSE ORDER THIS IS — one name.
 *
 * ⚠ ONE POSITION, ONE QUESTION, TWO ANSWERS. Only a SELLING team owns shops, so only there does a shop
 * name tell two rows apart. A warehouse sees many sellers' orders and holds no shops; root and admin
 * see everyone's. For all three the useful headline is the TEAM that sold it, and a Shop column would
 * be blank on every row.
 */
export function OwnerCell({
  shop,
  team,
  shopAction,
}: {
  /** Resolved shop, for a selling team's list. `undefined` when the reader is not one. */
  shop?: { name?: string; marketplace?: Marketplace; shopId?: bigint };
  /** Resolved team, for every other reader. */
  team?: { teamName?: string; teamType?: TeamType; teamId?: bigint };
  /**
   * A small action on the shop's badge line (ShopItem `badgeAction`) — the seller's Pesanan row's ✎
   * (an-orders-shop-is-fixed-from-the-list-row). Unset — every other caller, the drafts list included — the cell is as before.
   */
  shopAction?: ReactNode;
}) {
  if (team) {
    return <TeamItem team={team} />;
  }

  if (shop) {
    return <ShopItem shop={shop} badgeAction={shopAction} />;
  }

  return <Nothing testId="order-owner-none" />;
}

/**
 * WHEN WE WROTE IT DOWN, and WHO — one event, so one cell.
 *
 * THE SYSTEM'S DATE LEADS (owner); the second line is who typed it in — `created_by_user_id`, named by the
 * page (`useTypists`). No line at all when that was never recorded.
 *
 * `via` is the app that pushed a DRAFT (the-draft-row-names-the-person-and-the-app): the person and the app
 * answer the same question, so they share the second line — `oleh Ani via ScraperX` — and the cell stays two
 * lines. An order has no app, so the order list never passes it.
 */
export function CreatedCell({
  unix,
  by,
  via,
  isOverride = false,
}: {
  unix: bigint;
  by?: string;
  via?: string;
  /** The placement was Root's or the System Administrator's, from outside the team — the "by Root team" badge. */
  isOverride?: boolean;
}) {
  const { t } = useTranslation();
  const author = (by ?? "").trim();
  const app = (via ?? "").trim();

  let line = "";
  if (author !== "" && app !== "") line = t("orders.placedByVia", { name: author, via: app });
  else if (author !== "") line = t("orders.placedBy", { name: author });
  else if (app !== "") line = t("orders.placedVia", { via: app });

  return (
    <Stack gap="0.5" minW="0">
      <Text whiteSpace="nowrap" title={formatUnixDateTimeShortHover(unix)} data-testid="order-placed-at">
        {formatUnixDateTimeShort(unix)}
      </Text>

      {line !== "" && (
        <Flex align="center" gap="1" minW="0">
          <Under testId="order-placed-by" title={line}>
            {line}
          </Under>
          {isOverride && author !== "" && <RootTeamBadge size="xs" />}
        </Flex>
      )}
    </Stack>
  );
}

/**
 * THE MARKETPLACE'S CLOCK — when the buyer ordered, and when it has to be out.
 *
 * ⚠ THE PAIRING IS CAUSAL, not just convenient: the ship-by window RUNS FROM the storefront's order
 * time, so the second line is the first plus the platform's SLA. That is what makes them one fact read
 * twice rather than two things sharing a cell — which is where the deadline sat for one round, under
 * the resi, until it was clear the resi exists from the start and answers a different question.
 *
 * Both halves are the platform's own: `platform_created_at_unix` (required on every order since it existed —
 * platform-created-at-is-required-at-finalize) and `platform_shipment_deadline_unix` (optional). An order placed before
 * either field shows nothing on that line.
 */
export function MpDateCell({ unix, deadline }: { unix?: bigint; deadline?: bigint }) {
  const has = unix !== undefined && unix > 0n;
  const hasDeadline = deadline !== undefined && deadline > 0n;

  return (
    <Stack gap="0.5" minW="0" align="start">
      {has ? (
        <Text whiteSpace="nowrap" title={formatUnixDateTimeShortHover(unix)} data-testid="order-placed-mp">
          {formatUnixDateTimeShort(unix)}
        </Text>
      ) : (
        <Nothing testId="order-placed-mp-none" />
      )}

      {hasDeadline && <DeadlineCell unix={deadline} />}
    </Stack>
  );
}

/**
 * A DATE ON ITS OWN — the status-transition date.
 *
 * ⚠ THE SHAPE EXISTS AND THE LIST CANNOT READ IT. `OrderTimelineLog` is already `status` + `created_at_unix`,
 * which is exactly this, but the timeline is populated by `OrderDetail` only.
 */
export function DateCell({ unix, testId }: { unix?: bigint; testId?: string }) {
  if (unix === undefined || unix <= 0n) {
    return <Nothing testId={testId ? `${testId}-none` : undefined} />;
  }

  return (
    <Text whiteSpace="nowrap" title={formatUnixDateTimeShortHover(unix)} data-testid={testId}>
      {formatUnixDateTimeShort(unix)}
    </Text>
  );
}

/**
 * TOTAL BELI — what the order cost us, on one line.
 *
 * ```
 * total beli = subtotal produk (the COST) + biaya (the warehouse's fee)
 * ```
 *
 * The fee is the order's own, frozen when it was placed (`orderFee`).
 *
 * ⚠ TWO WAYS TO BE UNKNOWN, AND EITHER REFUSES. A `goods_cost` of 0 is unknown, not free (`order.proto`), and a `null` fee is
 * an order placed before fees were frozen — printing the half that IS known would read as a suspiciously cheap order.
 */
export function SpendCell({ goodsCost, fees }: { goodsCost: number; fees: number | null }) {
  const spend = orderSpend(goodsCost, fees ?? 0, goodsCost > 0 && fees !== null);

  return (
    <Text whiteSpace="nowrap" data-testid="order-spend">
      {spend === null ? "—" : formatRupiah(spend)}
    </Text>
  );
}

/**
 * WHAT THE STOREFRONT TOOK.
 *
 * ⚠ THE FIGURE IS THE ORDER'S HARGA JUAL (`orderSale`, harga-jual-is-the-subtotal-when-the-order-has-its-deductions):
 * the marketplace's subtotal when the order carries its breakdown, else what the buyer paid — the figure the list's
 * header sums and its Harga jual sort orders by on the server. For such an order what the buyer paid is a smaller muted
 * line under it, *Dibayar pembeli* (`buyerPaid`); an order without one is the one figure.
 */
export function MpTotalCell({
  sale,
  buyerPaid,
}: {
  /** The order's Harga jual — `orderSale(order)`. A double, frozen exact at placement. 0 = not recorded. */
  sale: number;
  /** What the buyer paid — `orderBuyerPaid(order)`: only for an order carrying its breakdown, else `undefined`. */
  buyerPaid?: number;
}) {
  const { t } = useTranslation();

  return (
    <Stack gap="0.5" minW="0" align="end">
      {sale > 0 ? (
        <Text whiteSpace="nowrap" data-testid="order-total-mp">
          {formatRupiah(sale)}
        </Text>
      ) : (
        <Nothing testId="order-total-mp-none" />
      )}

      {/* As TWO rows — *Dibayar pembeli* / *Rp 105.000*, each whole. As one row it widened the column (at 1181 that cut the
          Toko and *oleh …* cells of every row). */}
      {buyerPaid !== undefined && (
        <Under testId="order-buyer-paid" lines={2}>
          <Box as="span" display="block" whiteSpace="nowrap">
            {t("orders.buyerPaid")}
          </Box>
          <Box as="span" display="block" whiteSpace="nowrap">
            {formatRupiah(buyerPaid)}
          </Box>
        </Under>
      )}
    </Stack>
  );
}

/**
 * WHAT IS LEFT OF IT — the order's margin in a column of its own (owner), its percentage a badge under it.
 *
 * ```
 * margin     = harga MP − total beli
 * persentase = margin ÷ harga MP
 * ```
 *
 * ⚠ IT NEEDS THREE FACTS, SO IT HAS THREE WAYS TO BE UNKNOWN. A `platform_total` of 0 is NOT RECORDED,
 * not a sale of nothing; a `goods_cost` of 0 is unknown rather than free; a `null` fee was never priced — any one
 * missing and the margin refuses. A full-price order with no recorded platform payment would otherwise read
 * as −100%. The strip's census leaves out exactly the same orders (`OrderStatusCount.margin_unknown`).
 */
export function MarginCell({ sale, goodsCost, fees }: { sale: number; goodsCost: number; fees: number | null }) {
  const spend = orderSpend(goodsCost, fees ?? 0, goodsCost > 0 && fees !== null);
  const margin = orderMargin(sale, spend);

  if (margin === null) return <Nothing testId="order-margin-none" />;

  return (
    <Stack gap="0.5" minW="0" align="end">
      <Text whiteSpace="nowrap" data-testid="order-margin">
        {formatRupiah(margin)}
      </Text>
      <MarginPctBadge margin={margin} pct={orderMarginPct(sale, spend)} />
    </Stack>
  );
}

/** The margin's share of the sale — green while the order earns, red where it loses, as on the order's page. */
export function MarginPctBadge({ margin, pct }: { margin: number; pct: number | null }) {
  const text = formatMarginPct(pct);

  return text === null ? null : (
    <Badge colorPalette={margin < 0 ? "error" : "success"} size="sm" flexShrink={0} data-testid="order-margin-pct">
      {text}
    </Badge>
  );
}

const URGENCY_STYLE: Record<Urgency, { palette: string; solid: boolean }> = {
  overdue: { palette: "error", solid: true },
  urgent: { palette: "warning", solid: true },
  today: { palette: "warning", solid: false },
  later: { palette: "gray", solid: false },
};

/**
 * WHEN IT HAS TO BE OUT — and it is meant to be LOUD.
 *
 * ⚠ THE COLOUR IS A ROLE, NEVER A HUE — `error` / `warning`, so a palette change reaches it. This is
 * also the one place on the row where those roles are EARNED: every other cell states a fact about the
 * order, while this one is the app telling somebody to act.
 *
 * Four bands, because "late" and "late by four days" are not the same news:
 *
 * | band | when | how it reads |
 * | --- | --- | --- |
 * | overdue | past | SOLID error, and the row is tinted behind it |
 * | urgent | within 6 hours | SOLID warning |
 * | today | within 24 hours | quiet warning |
 * | later | beyond that | plain, in the gray of any other date |
 *
 * The deadline is the marketplace's own ship-by time, `platform_shipment_deadline_unix`, read through `orderDeadline`,
 * which also stops the clock at handover. The bands are fixed (the-urgency-bands-are-6-and-24-hours).
 */
export function DeadlineCell({ unix }: { unix: bigint }) {
  const { t } = useTranslation();

  const hours = hoursFromNow(unix);
  const band = deadlineUrgency(hours);
  const style = URGENCY_STYLE[band];

  // Whole hours under a day, whole days above it. "4 hari lagi" is what somebody plans around; "97 jam
  // lagi" is a number they would have to divide first.
  //
  // ⚠ REMAINING TIME ROUNDS DOWN AND LATENESS ROUNDS UP — never the other way. `Math.round` on 36 hours
  // left reads "2 days", which is time the person does not have; on 36 hours late it reads "1 day",
  // which is less trouble than they are in. Both errors point the same way, and it is the wrong way.
  const away = Math.abs(hours);
  const whole = hours < 0 ? Math.ceil : Math.floor;
  const amount = away < 24 ? Math.max(1, whole(away)) : Math.max(1, whole(away / 24));
  const unit = away < 24 ? "hours" : "days";
  const label = t(`orders.deadline.${band === "overdue" ? "late" : "left"}.${unit}`, {
    count: amount,
  });

  if (band === "later") {
    return (
      <Under testId="order-deadline">
        <span title={formatUnixDateTime(unix)}>{label}</span>
      </Under>
    );
  }

  return (
    <Badge
      colorPalette={style.palette}
      variant={style.solid ? "solid" : "subtle"}
      size="sm"
      gap="1"
      whiteSpace="nowrap"
      title={formatUnixDateTime(unix)}
      data-testid="order-deadline"
      data-urgency={band}
    >
      <Icon as={Clock} boxSize="3" />
      {label}
    </Badge>
  );
}

// ── The cells both order lists draw — the warehouse's and the selling team's ─────────────────────

/** An order's own number — marked only when the search is that number, whole. */
export function OrderNumber({ id, term }: { id: bigint; term?: string }) {
  return <SearchMark text={`#${id}`} term={isRecordNumber(id, term) ? `#${id}` : undefined} />;
}

/**
 * WHAT THE SEARCH FOUND IT BY THAT THE ROW DOES NOT DRAW — its buyer's name or phone (a-search-marks-what-it-found).
 * Nothing when the row is there for something it shows.
 */
export function FoundBuyer({
  order,
  term,
  testId,
}: {
  order: Pick<Order, "customerName" | "customerPhone">;
  term?: string;
  testId: string;
}) {
  const found = [
    { icon: UserRound, text: order.customerName },
    { icon: Phone, text: order.customerPhone },
  ].filter((fact) => isFoundIn(fact.text, term));

  if (found.length === 0) return null;

  return (
    <Stack gap="0.5" fontSize="xs" minW="0" data-testid={testId}>
      {found.map((fact) => (
        <Flex key={fact.text} align="center" gap="1.5" minW="0">
          <Icon as={fact.icon} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate title={fact.text}>
            <SearchMark text={fact.text} term={term} />
          </Span>
        </Flex>
      ))}
    </Stack>
  );
}

/** WHOSE ORDER — the selling team's name over its code (a-lists-team-is-its-name-over-its-code). */
export function SellerCell({ name, code, testId, codeTestId }: { name: string; code?: string; testId: string; codeTestId: string }) {
  return (
    <Stack gap="1" align="start" minW="0" data-testid={testId}>
      <Span lineClamp={1}>{name || "—"}</Span>
      {code && (
        <Badge colorPalette="gray" variant="subtle" data-testid={codeTestId}>
          {code}
        </Badge>
      )}
    </Stack>
  );
}

/**
 * THE STOREFRONT AND ITS NAME FOR THE ORDER — the marketplace's logo and the shop's name, `(S) Melati Official`, over the
 * order id the marketplace prints on the label, which is what a packer matches the parcel against (copyable). No
 * marketplace NAME (a-shop-cell-is-its-logo-and-its-name) — the logo says it; hovering it says the name.
 */
export function ShopRefCell({
  shop,
  orderRefId,
  mark,
  highlight,
}: {
  shop?: { name: string; marketplace: Marketplace };
  orderRefId: string;
  mark?: ReactNode;
  /** The list's search term — its place in the order id is marked yellow. */
  highlight?: string;
}) {
  const ref = orderRefId.trim();

  return (
    <Stack gap="0.5" minW="0" align="start">
      <Flex align="center" gap="1.5" minW="0">
        {shop ? (
          <>
            <Box as="span" display="inline-flex" flexShrink={0} title={marketplaceLabel(shop.marketplace)}>
              <BrandLogo marketplace={shop.marketplace} />
            </Box>
            <Text lineClamp={1} data-testid="order-shop-name">
              {shop.name}
            </Text>
          </>
        ) : (
          <Nothing testId="order-shop-none" />
        )}
        {mark}
      </Flex>
      {ref === "" ? <OrderRefNone /> : <CopyText value={ref} fontSize="xs" highlight={highlight} testId="order-ref" />}
    </Stack>
  );
}

/**
 * THE AIR WAYBILL — the courier over the tracking number (copyable). The column packing and handover are
 * done by: parcels are grouped by courier, and the number is what the courier scans.
 */
export function AwbCell({
  channelId,
  code,
  mark,
  highlight,
  tracked = false,
}: {
  channelId: bigint;
  code?: string;
  mark?: ReactNode;
  /** The list's search term — its place in the resi is marked yellow. */
  highlight?: string;
  /** The ↗ to the courier's tracking page after the resi, where the courier has one — the selling team's list. */
  tracked?: boolean;
}) {
  const value = (code ?? "").trim();
  const trackingHref = useTrackingHref(channelId, value);

  return (
    <Stack gap="0.5" minW="0" align="start">
      {channelId > 0n ? <OrderCourierBadge channelId={channelId} /> : <Nothing testId="order-courier-none" />}
      <Flex align="center" gap="1">
        {value === "" ? <Nothing testId="order-receipt-none" /> : <CopyText value={value} mono fontSize="xs" maxW="10rem" highlight={highlight} testId="order-receipt" />}
        {tracked && trackingHref && <TrackingLink href={trackingHref} testId="order-receipt-track" />}
        {mark}
      </Flex>
    </Stack>
  );
}

/**
 * A DATE, AND HOW LONG AGO — or, when given, something more pressing on the second line (the deadline
 * that runs from the marketplace's date replaces its "ago": one fact read twice).
 */
export function DateAgoCell({
  unix,
  under,
  mark,
  testId,
}: {
  unix?: bigint;
  /** Replaces the "ago" line — the deadline, when there is one. */
  under?: ReactNode;
  mark?: ReactNode;
  testId?: string;
}) {
  if (unix === undefined || unix <= 0n) {
    return <Nothing testId={testId ? `${testId}-none` : undefined} />;
  }

  return (
    <Stack gap="0.5" minW="0" align="start">
      <Flex align="center" gap="1">
        <Text fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(unix)} data-testid={testId}>
          {formatUnixDateTimeShort(unix)}
        </Text>
        {mark}
      </Flex>
      {under ?? <Under testId={testId ? `${testId}-ago` : undefined}>{formatUnixRelative(unix)}</Under>}
    </Stack>
  );
}
