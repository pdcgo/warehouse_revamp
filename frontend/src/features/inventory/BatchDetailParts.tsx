import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Card, Flex, Grid, Heading, Icon, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import {
  CalendarCheck,
  Hourglass,
  PackageCheck,
  PackageMinus,
  PackageOpen,
  PackageX,
  ShoppingCart,
  Tag,
  UserRoundCheck,
} from "lucide-react";

import { Fact } from "../../components/chrome/DetailSection";
import { InfoFact } from "../../components/chrome/InfoFact";
import { type DateRange, DateRangePicker } from "../../components/datetime/DateRangePicker";
import { TeamItem } from "../../components/entity/TeamItem";
import type { PreviewTarget } from "../../components/feedback/ImagePreview";
import { ProductListItem } from "../../components/products/ProductListItem";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";
import type { MovementKind, StockBatch } from "../../gen/warehouse/inventory/v1/inventory_pb";
import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDate, formatUnixDateShort, formatUnixDateTime } from "../../lib/datetime";
import { isExpiringSoon } from "../../lib/expiry";
import { formatRupiah } from "../../lib/money";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../orders/SummaryCard";
import { ExpiryLine, ExpiryMark } from "./BatchExpiry";
import { BatchStockBadge } from "./BatchRowCells";
import { ExpiryLeft, expiryBand } from "./ExpiryCell";
import { MovementKindSelect } from "./MovementKindSelect";

// A BATCH'S PAGE, IN ITS PARTS — the warehouse's (pages/batch-detail) and a selling team's (pages/selling-batch-detail)
// draw the same ones, so the two pages cannot disagree. Every test id starts with the page's `prefix`.

/** A batch's money, or that its cost is not known. */
function useCost(batch: StockBatch) {
  const { t } = useTranslation();

  return (value: number) => (batch.costKnown ? formatRupiah(value) : t("batchDetail.costUnknown"));
}

/**
 * BESIDE THE NUMBER — whether anything is left (Tersedia / Habis, the list's badge), and its expiry once that is near or
 * past: the day on a desktop, how long is left on a phone, amber or red.
 */
export function BatchTitleBadges({ batch, prefix }: { batch: StockBatch; prefix: string }) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const near = batch.expiresOnUnix > 0n && isExpiringSoon(batch.expiresOnUnix);

  return (
    <>
      <BatchStockBadge batch={batch} list={prefix} />
      {near &&
        (phone ? (
          <ExpiryLine unix={batch.expiresOnUnix} testId={`${prefix}-expiring`} />
        ) : (
          <Badge
            colorPalette={expiryBand(batch.expiresOnUnix) === "past" ? "error" : "warning"}
            whiteSpace="nowrap"
            data-testid={`${prefix}-expiring`}
          >
            <Icon as={Hourglass} boxSize="3" />
            {t("batchDetail.expiring", { date: formatUnixDateShort(batch.expiresOnUnix) })}
          </Badge>
        ))}
    </>
  );
}

/**
 * WHAT IT IS A BATCH OF, AND WHOSE OR WHERE — one full-width card (the-batch-product-is-one-full-card), its two halves at
 * one size (the-owner-weighs-the-same-as-its-product); on a phone one under the other.
 *
 *   ┌───────────────────────────────────────────────────────────────┐
 *   │ [img]  Beras Pandan Wangi 5kg           │ [TM]  Toko Melati    │
 *   │        SKU-BERAS-5K ⧉                   │       (SL-01)        │
 *   └───────────────────────────────────────────────────────────────┘
 */
export function BatchSubject({
  batch,
  product,
  party,
  prefix,
  onPreview,
}: {
  batch: StockBatch;
  product: Product | null;
  /** Its owner, on the warehouse's page; the warehouse holding it, on the owner's. */
  party?: {
    testId: string;
    id: bigint;
    name: string;
    code?: string;
    type: TeamType;
    imageUrl: string;
  };
  prefix: string;
  /** Opens a picture big — the product's cover, or the team's (a-small-picture-opens-its-preview). */
  onPreview: (target: PreviewTarget) => void;
}) {
  const phone = useIsMobile();
  const size = phone ? "md" : "lg";
  // The cover at its full size — the thumbnail only when there is no full one.
  const cover = product?.defaultImageUrl || product?.defaultImageThumbnailUrl || "";

  return (
    <Card.Root data-testid={`${prefix}-product-card`}>
      <Card.Body>
        <Flex direction={phone ? "column" : "row"} align={phone ? "stretch" : "center"} gap="card">
          <Box data-testid={`${prefix}-product-name`} flex="1" minW="0">
            <ProductListItem
              productCodeCopyable
              size={size}
              product={
                product
                  ? { ...product, teamId: undefined }
                  : { id: batch.productId, name: batch.name, productCode: batch.productCode }
              }
              onImageClick={
                cover
                  ? () =>
                      onPreview({
                        src: cover,
                        title: product?.name ?? batch.name,
                        caption: product?.productCode ?? batch.productCode,
                      })
                  : undefined
              }
            />
          </Box>
          {party && (
            <Box
              data-testid={party.testId}
              minW="0"
              flexShrink={0}
              {...(phone ? { borderTopWidth: "1px", pt: "card" } : { borderStartWidth: "1px", ps: "section", minW: "16rem" })}
            >
              <TeamItem
                size={size}
                caption={
                  party.code && (
                    <Badge colorPalette="gray" variant="subtle" data-testid={`${party.testId}-code`}>
                      {party.code}
                    </Badge>
                  )
                }
                team={{ teamId: party.id, teamName: party.name, teamType: party.type, imageUrl: party.imageUrl }}
                // Initials have nothing to open.
                onImageClick={() => party.imageUrl && onPreview({ src: party.imageUrl, title: party.name })}
              />
            </Box>
          )}
        </Flex>
      </Card.Body>
    </Card.Root>
  );
}

/**
 * THE BATCH'S LIFE, IN FIVE CARDS — Tiba = Rusak + Hilang + Terpakai + Siap, each its units over what they are worth. Siap
 * leads and every card says what it counts (ready-leads-and-each-figure-says-what-it-counts); the icons and the colours
 * are the box's five cards' (BoxStatCards): Rusak red and Hilang amber, only above 0. On a phone Siap stands at the left over
 * two rows, the four after it beside and under it.
 */
export function BatchFigures({
  batch,
  prefix,
  worth,
  worthMark,
}: {
  batch: StockBatch;
  prefix: string;
  /**
   * What the units that left were worth, from the batch's own rows — never units × today's price
   * (a-late-cost-is-an-expense-not-a-revaluation). Not given where the read does not carry it: `worthMark` says so.
   */
  worth?: { broken: number; lost: number; used: number };
  worthMark?: ReactNode;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const cost = useCost(batch);

  const card = (
    key: "ready" | "arrived" | "broken" | "lost" | "used",
    icon: LucideIcon,
    units: bigint,
    value: number | undefined,
    tone?: "error" | "warning",
  ) => (
    <SummaryCard
      key={key}
      emphasis={key === "ready"}
      tall={key === "ready" ? tallWhenOdd(5, phone) : undefined}
      large
      small={phone}
      icon={icon}
      label={t(`batchDetail.${key}`)}
      mark={value === undefined ? worthMark : undefined}
      value={<Span data-testid={`${prefix}-${key}`}>{units.toString()}</Span>}
      valueTone={units > 0n ? tone : undefined}
      line={value === undefined ? undefined : <Span data-testid={`${prefix}-${key}-amount`}>{cost(value)}</Span>}
      note={t(`batchDetail.${key}Note`)}
      noteLines={2}
      testId={`${prefix}-${key}-card`}
    />
  );

  return (
    <SummaryStrip testId={`${prefix}-lifecycle`}>
      {card("ready", PackageCheck, batch.ready, batch.readyValue)}
      {card("arrived", PackageOpen, batch.arrived, batch.lineCost)}
      {card("broken", PackageX, batch.broken, worth?.broken, "error")}
      {card("lost", PackageMinus, batch.lost, worth?.lost, "warning")}
      {card("used", ShoppingCart, batch.used, worth?.used)}
    </SummaryStrip>
  );
}

/**
 * THE BATCH'S OWN RECORD — who took it in and when, what one unit cost, how long it keeps. Facts one under the other in
 * the section's card on a desktop; on a phone a list by icons (the-phones-delivery-facts-are-a-list). Where it came from is
 * the pill under the page's title, not a fact here.
 */
export function BatchFacts({
  batch,
  prefix,
  acceptedByName,
  correctedFrom,
}: {
  batch: StockBatch;
  prefix: string;
  /** Read best-effort — "" when it could not be. */
  acceptedByName: string;
  /** The unit cost before its newest correction; undefined when it was never corrected. */
  correctedFrom?: number;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const cost = useCost(batch);

  const facts: { key: string; label: string; icon: LucideIcon; value?: ReactNode }[] = [
    {
      key: "received-by",
      label: t("batchDetail.acceptedBy"),
      icon: UserRoundCheck,
      value: acceptedByName ? <Span data-testid={`${prefix}-received-by`}>{acceptedByName}</Span> : undefined,
    },
    {
      key: "arrived",
      label: t("batchDetail.arrivedAt"),
      icon: CalendarCheck,
      value: <Span data-testid={`${prefix}-arrived-date`}>{formatUnixDateTime(batch.createdAtUnix)}</Span>,
    },
    {
      key: "unit-cost",
      label: t("batchDetail.unitCost"),
      icon: Tag,
      value: (
        <>
          <Span data-testid={`${prefix}-unit-cost`}>{cost(batch.unitCost)}</Span>
          {correctedFrom !== undefined && (
            <Text fontSize="xs" fontWeight="normal" color="fg.muted" data-testid={`${prefix}-unit-cost-corrected`}>
              {t("correctPrice.info.correctedFrom", { from: formatRupiah(correctedFrom) })}
            </Text>
          )}
        </>
      ),
    },
    {
      key: "expiry",
      label: t("batchDetail.expiry"),
      icon: Hourglass,
      value:
        batch.expiresOnUnix > 0n ? (
          <Flex align="center" gap="2" wrap="wrap">
            <Span data-testid={`${prefix}-expiry`}>{formatUnixDate(batch.expiresOnUnix)}</Span>
            <ExpiryLeft asBadge unix={batch.expiresOnUnix} testId={`${prefix}-expiry-left`} />
          </Flex>
        ) : (
          <ExpiryMark unix={0n} testId={`${prefix}-expiry`} />
        ),
    },
  ];

  return phone ? (
    <Stack gap="3" separator={<StackSeparator />} data-testid={`${prefix}-facts`}>
      {facts.map((fact) => (
        <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
          {fact.value}
        </InfoFact>
      ))}
    </Stack>
  ) : (
    <SimpleGrid columns={1} gap="card" data-testid={`${prefix}-facts`}>
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label}>
          {fact.value}
        </Fact>
      ))}
    </SimpleGrid>
  );
}

/**
 * RIWAYAT — its two filters over its list (riwayat-filters-by-one-kind): Kegiatan, then the date, the wider of the two, as
 * every strip ends with its date. On a phone one under the other, each opening a drawer
 * (a-phone-filter-opens-from-the-bottom), and the list in a card of its own.
 */
export function BatchHistory({
  prefix,
  range,
  onRange,
  kind,
  onKind,
  children,
}: {
  prefix: string;
  range: DateRange;
  onRange: (range: DateRange) => void;
  kind: MovementKind;
  onKind: (kind: MovementKind) => void;
  /** The ledger and its pager. */
  children: ReactNode;
}) {
  const phone = useIsMobile();

  return (
    <Stack gap="card">
      <Grid
        templateColumns={phone ? "minmax(0, 1fr)" : "minmax(0, 3fr) minmax(0, 4fr)"}
        gap={phone ? "2" : "card"}
        data-testid={`${prefix}-history-filters`}
      >
        <MovementKindSelect value={kind} onChange={onKind} testId={`${prefix}-kind`} sheetOnPhone />
        <DateRangePicker value={range} onChange={onRange} testId={`${prefix}-date`} full clearable sheetOnPhone />
      </Grid>
      {phone ? (
        <Card.Root>
          <Card.Body>
            <Stack gap="card">{children}</Stack>
          </Card.Body>
        </Card.Root>
      ) : (
        children
      )}
    </Stack>
  );
}

/** A part of a phone's tab with a title of its own — on the page, no card round it (a-phone-detail-pages-sections-are-not-cards). */
export function PhonePart({
  icon,
  title,
  description,
  children,
  testId,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Stack gap="card" data-testid={testId}>
      <Stack gap="0.5">
        <Flex align="center" gap="2">
          <Icon as={icon} boxSize="4" color="fg.muted" />
          <Heading size="sm">{title}</Heading>
        </Flex>
        {description && (
          <Text fontSize="sm" color="fg.muted">
            {description}
          </Text>
        )}
      </Stack>
      {children}
    </Stack>
  );
}
