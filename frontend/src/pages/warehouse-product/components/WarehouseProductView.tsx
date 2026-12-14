import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Card,
  Field,
  Flex,
  Grid,
  HStack,
  Icon,
  Image,
  NativeSelect,
  Span,
  Stack,
  StackSeparator,
  Table,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowRightLeft, History, Package, Pencil } from "lucide-react";

import { CompactActions } from "../../../components/chrome/CompactActions";
import { Section } from "../../../components/chrome/DetailSection";
import { ENDS_BARE } from "../../../components/chrome/GrowingPager";
import { InfoFact } from "../../../components/chrome/InfoFact";
import { SectionNav } from "../../../components/chrome/SectionNav";
import { TeamItem } from "../../../components/entity/TeamItem";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { MovementTable, type MovementRow } from "../../../features/inventory/MovementTable";
import { RackPill } from "../../../features/inventory/RackPill";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { ProductStickyStrip, ProductTitleRow } from "../../../features/products/ProductTitleRow";
import type { ProductTag } from "../../../features/products/tags/productTags";
import { RestockTagChips } from "../../../features/restock/RestockTagChips";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../../layouts/shell";
import { daysSinceUnix, formatUnixDate, formatUnixDateShort, formatUnixDateTime } from "../../../lib/datetime";
import { isExpiringSoon } from "../../../lib/expiry";
import { formatRupiah } from "../../../lib/money";
import { enterStep } from "../../../lib/motion";
import { useScrollSpy } from "../../../lib/useScrollSpy";
import { useStickyTitle } from "../../../lib/useStickyTitle";
// The last count as a badge (last-opname-is-a-badge) — the inventory screens' one (features/inventory, #446).
import { LastCountBadge, lastCountState } from "../../../features/inventory/LastCountBadge";
import {
  WAREHOUSE_PRODUCT_MAIN_SECTIONS,
  WAREHOUSE_PRODUCT_SECTION_KEYS,
  type WarehouseProductSectionKey,
  warehouseProductSection,
  warehouseProductSectionDomId,
} from "../sections";

// ── What the page shows (#446) ───────────────────────────────────────────────────────────────────────────────────────
//
// Everything the six tabs read, as plain figures: the page (pages/warehouse-product/index.tsx) fills it from its own
// reads through `warehouseProductViewData` (../viewData.ts — useWarehouseProduct, useWarehouseProductActivity,
// useCostLayers, useProductBatches, usePlacementList, useProductStockSummary, useProductTagsOf); no read was added for
// the page's shape.

/** One rack (or the unplaced pile, `rackId` 0) holding the product now, with its last in, out and count. */
export interface RackLine {
  rackId: bigint;
  code: string;
  /** The rack's name — "" when it has none. */
  name: string;
  onHand: bigint;
  lastOutUnix: bigint;
  lastInUnix: bigint;
  lastOpnameUnix: bigint;
}

/** One cost layer — the units left at one frozen cost. */
export interface CostLayerLine {
  unitCost: number;
  costKnown: boolean;
  onHand: bigint;
  amount: number;
}

/** One delivery's batch of it — the Batches tab's row. */
export interface BatchLine {
  id: bigint;
  deliveryId: bigint;
  receiptNo: string;
  arrived: bigint;
  /** Broken + lost — the tab's one Damaged column. */
  damaged: bigint;
  used: bigint;
  ready: bigint;
  lineCost: number;
  costKnown: boolean;
  /** 0 = it does not expire. */
  expiresOnUnix: bigint;
}

/** A restock or an order named by its number, and when. */
export interface RecordRef {
  id: bigint;
  unix: bigint;
}

export interface WarehouseProductData {
  product: { id: bigint; name: string; productCode: string; imageUrl: string; archived: boolean };
  /** The selling team that owns it — null when it could not be read. */
  owner: { id: bigint; name: string; imageUrl: string } | null;
  tags: ProductTag[];
  racks: RackLine[];
  /**
   * The warehouse's rack codes by id — the racks the product has LEFT too, which `racks` (where it sits now) no longer
   * lists: a ledger row on one reads its code, never `#41`.
   */
  rackCodes: Map<string, string>;
  /** The same racks' names by id (absent or "" = the code alone) — a ledger row on a rack it has left names it too. */
  rackNames?: Map<string, string>;
  layers: CostLayerLine[];
  /**
   * The stock's value here — the SERVER's figure (ProductStockSummary's ready value: the list's *Nilai stok* rule, the
   * old *Nilai siap*, and what the cost layers' total sums), never re-added from the loaded layers. null = not read yet.
   */
  stockValue: number | null;
  batches: BatchLine[];
  /** Its newest count (opname) in this warehouse, unix seconds — 0 = never counted here. */
  lastCountedUnix: bigint;
  /** Units on their way here on a restock not yet accepted. */
  incoming: bigint;
  lastOrder: RecordRef | null;
  lastRestock: RecordRef | null;
  history: MovementRow[];
  placementHistory: MovementRow[];
  actorNames: Map<string, string>;
}

/** What the figures add up from the page's own rows — one rule, so the page cannot sum it another way. */
export function warehouseProductFigures(data: WarehouseProductData) {
  const onHand = data.racks.reduce((sum, r) => sum + r.onHand, 0n);
  // The value is the server's (stockValue) — a sum of the layers loaded here would miss a page past the first and read
  // Rp 0 while they are still coming. ONE figure for the strip and Harga Modal's footer (README ⚠11).
  const value = data.stockValue;
  const unknownCostUnits = data.layers.reduce((sum, l) => sum + (l.costKnown ? 0n : l.onHand), 0n);
  const shelves = data.racks.filter((r) => r.rackId !== 0n && r.onHand > 0n).length;
  const unplaced = data.racks.filter((r) => r.rackId === 0n).reduce((sum, r) => sum + r.onHand, 0n);
  const costKnown = data.layers.length === 0 || data.layers.some((l) => l.costKnown);

  return { onHand, value, unknownCostUnits, shelves, unplaced, costKnown };
}

/**
 * A WAREHOUSE'S PRODUCT PAGE IN THE SELLING SHAPE (#446, the-warehouse-product-pages-take-the-selling-shape;
 * the-product-page-is-one-page-of-sections). ONE page of sections in place of the six tabs, in the detail pages' family
 * (the batch page's: a-detail-leads-with-its-subject-card, the-figure-sought-leads-and-each-says-what-it-counts,
 * info-is-the-last-section, a-phone-detail-page-has-no-section-chips):
 *
 *   ┌ Rak      ┐  ←  Beras Pandan Wangi 5kg                                   [⇄ Pindahkan] [✎ Sesuaikan]
 *   │ Batch    │     SKU-BERAS-5K ⧉
 *   │ Harga …  │  ┌ [img]  Tag: (Laris) (Promo Lebaran)              │ [TM] Toko Melati · Pemilik ┐
 *   │ Riwayat… │  [Tersedia 7 pcs] [Nilai stok Rp 74.000] [Rak 2] [Terakhir dihitung 25 Nov]
 *   │ Riwayat… │  ┌ Rak ─ where it sits now ─────────────┐  ┌ Info ── Dalam perjalanan · Pesanan terakhir ┐
 *   └ Info     ┘  ┌ Batch ┐ ┌ Harga Modal ┐ ┌ Riwayat Stok ┐ ┌ Riwayat Penempatan ┐
 *
 * THE LIVE PAGE — the route `/inventories/products/:id` draws it (pages/warehouse-product/index.tsx, phase L2: the owner
 * accepted the prototype on 2026-12-14), in place of the six tabs.
 */
export function WarehouseProductView({
  data,
  writes,
  onBack,
  onAdjust,
  onMove,
}: {
  data: WarehouseProductData;
  /** May adjust and move — a monitor reads only (the-admin-team-monitors-read-only). */
  writes: boolean;
  onBack: () => void;
  onAdjust: () => void;
  onMove: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  // Info beside Rak only where Rak keeps its five columns whole beside it — Chakra's `2xl` (a 1536+ screen). At 1440 Rak
  // would get ~590px and cut its *Opname terakhir* column, so Info goes last there (info-is-the-last-section's narrow
  // case). The batch page's Penempatan has fewer columns, which is why it sits beside from `xl`.
  const wide = useBreakpointValue({ base: false, "2xl": true }, { ssr: false }) ?? false;
  const stick = useStickyTitle(true, isMobile);
  const { active, scrollTo } = useScrollSpy(
    true,
    stick.bar,
    WAREHOUSE_PRODUCT_SECTION_KEYS,
    warehouseProductSectionDomId,
    wide ? WAREHOUSE_PRODUCT_MAIN_SECTIONS : undefined,
  );
  const navSections = WAREHOUSE_PRODUCT_SECTION_KEYS.map((key) => ({
    key,
    label: t(warehouseProductSection(key).titleKey),
    icon: warehouseProductSection(key).icon,
  }));

  // The ledgers filter by batch, and Placement History also by rack — over the loaded page, as the tabs did. "" = All.
  const [historyBatch, setHistoryBatch] = useState("");
  const [phRack, setPhRack] = useState("");
  const [phBatch, setPhBatch] = useState("");

  const { product, owner } = data;
  const figures = warehouseProductFigures(data);
  // A rack's code: where it sits now first, then the warehouse's registry (a rack it has LEFT — a ledger row on it), never
  // a blank; the unplaced pile in words (#135).
  const rackLines = new Map(data.racks.map((r) => [r.rackId.toString(), r]));
  const rackLabel = (rackId: bigint): string =>
    rackId === 0n
      ? t("racks.select.unplaced")
      : (rackLines.get(rackId.toString())?.code ?? data.rackCodes.get(rackId.toString()) ?? `#${rackId.toString()}`);
  const rackName = (rackId: bigint): string =>
    rackId === 0n ? "" : (rackLines.get(rackId.toString())?.name || data.rackNames?.get(rackId.toString()) || "");

  // Each batch by its own number (#157) — the option reads what the Batch column reads.
  const batchOptions = data.batches.map((b) => ({ value: b.id.toString(), label: `#${b.id}` }));
  const phRackIds = [...new Set(data.placementHistory.map((m) => m.rackId ?? 0n))];
  const history = historyBatch ? data.history.filter((m) => m.batchId.toString() === historyBatch) : data.history;
  const placementHistory = data.placementHistory.filter((m) => {
    if (phRack && (m.rackId ?? 0n).toString() !== phRack) return false;
    if (phBatch && m.batchId.toString() !== phBatch) return false;
    return true;
  });

  const money = (known: boolean, v: number) => (known ? formatRupiah(v) : t("warehouseProduct.costUnknown"));
  // The stock's value — a dash until the server's figure has come (as *Nilai siap* read); unknown said, never Rp 0 (#74).
  const stockValue = figures.value === null ? "—" : money(figures.costKnown, figures.value);

  // ── THE TITLE ROW — the selling product page's (ProductTitleRow): back, the NAME with its code to copy under it, the
  // actions held to the right; drawn twice, the page's and the bar that sticks once the heading has gone behind it. ──────
  const actions = (stuck: boolean) => {
    if (!writes) return null;
    const suffix = stuck ? "-sticky" : "";

    // On a phone, and in the sticky bar, their icons (a-phone-header-action-is-an-icon) — two, so both stay out.
    return stuck || isMobile ? (
      <CompactActions
        menuLabel={t("inventory.rowActions")}
        actions={[
          { id: "move", label: t("inventory.move"), icon: ArrowRightLeft, testId: `wp-action-move${suffix}`, onClick: onMove },
          { id: "adjust", label: t("inventory.adjust"), icon: Pencil, testId: `wp-action-adjust${suffix}`, onClick: onAdjust },
        ]}
      />
    ) : (
      <HStack gap="2" flexShrink={0}>
        <Button variant="outline" data-testid="wp-action-move" onClick={onMove}>
          <Icon as={ArrowRightLeft} boxSize="4" />
          {t("inventory.move")}
        </Button>
        <Button variant="outline" data-testid="wp-action-adjust" onClick={onAdjust}>
          <Icon as={Pencil} boxSize="4" />
          {t("inventory.adjust")}
        </Button>
      </HStack>
    );
  };

  const titleRow = (stuck: boolean) => (
    <ProductTitleRow
      stuck={stuck}
      prefix="warehouse-product"
      backLabel={t("warehouseProduct.back")}
      onBack={onBack}
      name={product.name}
      sku={product.productCode}
      badges={
        product.archived && (
          <Badge colorPalette="gray" flexShrink={0} data-testid={stuck ? undefined : "warehouse-product-archived"}>
            {t("products.picker.archived")}
          </Badge>
        )
      }
      actions={actions(stuck)}
    />
  );

  // ── THE SUBJECT CARD (a-detail-leads-with-its-subject-card) — the product and WHOSE it is, at one size, a thin line
  // between: its picture (opens big) and its tags, read-only here (products-have-their-own-tag-list, 🔄 who sees); the
  // owning team as a batch's page names it. The name and code are the title row's, so the card does not say them again. ──
  const picture = product.imageUrl ? (
    <Box
      as="button"
      flexShrink={0}
      borderRadius="l2"
      overflow="hidden"
      boxSize={isMobile ? "12" : "16"}
      aria-label={product.name}
      data-testid="warehouse-product-picture"
      onClick={() => setPreview({ src: product.imageUrl, title: product.name, caption: product.productCode })}
    >
      <Image src={product.imageUrl} alt="" boxSize="full" objectFit="cover" />
    </Box>
  ) : (
    <Flex
      flexShrink={0}
      boxSize={isMobile ? "12" : "16"}
      borderRadius="l2"
      bg="bg.muted"
      align="center"
      justify="center"
      color="fg.subtle"
      data-testid="warehouse-product-picture"
    >
      <Icon as={Package} boxSize="6" />
    </Flex>
  );

  const heading = (
    <Stack gap="2" ref={stick.title}>
      {titleRow(false)}
      <Card.Root data-testid="warehouse-product-card">
        <Card.Body>
          <Flex direction={isMobile ? "column" : "row"} align={isMobile ? "stretch" : "center"} gap="card">
            <HStack gap="card" flex="1" minW="0" align="center">
              {picture}
              <Stack gap="1" minW="0">
                <Text fontSize="sm" color="fg.muted">
                  {t("products.tags.column")}
                </Text>
                {data.tags.length > 0 ? (
                  <RestockTagChips tags={data.tags} max={data.tags.length} wrap testId="wp-tags" />
                ) : (
                  <Text fontSize="sm" color="fg.subtle" data-testid="wp-tags-none">
                    {t("warehouseProduct.noTags")}
                  </Text>
                )}
              </Stack>
            </HStack>
            {/* The owner half is always drawn — an owner whose name could not be read says *Tidak ada*, as the old Info
                tab's *Pemilik* did (nothing the tabs showed is dropped). */}
            <Box
              data-testid="warehouse-product-owner"
              minW="0"
              flexShrink={0}
              {...(isMobile ? { borderTopWidth: "1px", pt: "card" } : { borderStartWidth: "1px", ps: "section", minW: "16rem" })}
            >
              {owner ? (
                <TeamItem
                  size={isMobile ? "md" : "lg"}
                  caption={t("warehouseProduct.owner")}
                  team={{ teamId: owner.id, teamName: owner.name, teamType: TeamType.SELLING, imageUrl: owner.imageUrl }}
                  onImageClick={owner.imageUrl ? () => setPreview({ src: owner.imageUrl, title: owner.name }) : undefined}
                />
              ) : (
                <Stack gap="0">
                  <Text fontSize="sm" color="fg.muted">
                    {t("warehouseProduct.owner")}
                  </Text>
                  <Text color="fg.subtle" data-testid="warehouse-product-owner-none">
                    {t("warehouseProduct.none")}
                  </Text>
                </Stack>
              )}
            </Box>
          </Flex>
        </Card.Body>
      </Card.Root>
    </Stack>
  );

  // ── THE KEY FIGURES, the card strip (the-figure-sought-leads-and-each-says-what-it-counts): what is here leads, then what
  // it is worth, on how many racks, and when it was last counted — each saying what it counts. ─────────────────────────
  // The ids the live page's figures carry today stay on the same facts (warehouse-product-onhand: the number alone, as a
  // batch page's figure; warehouse-product-ready-value: the stock's value, the Info tab's *Ready value*).
  const countState = lastCountState(data.lastCountedUnix);
  const figureStrip = (
    <SummaryStrip testId="wp-figures">
      <SummaryCard
        emphasis
        label={t("warehouseProduct.figure.onHand")}
        value={<Span data-testid="warehouse-product-onhand">{figures.onHand.toString()}</Span>}
        note={t("warehouseProduct.figure.onHandNote")}
        noteLines={2}
        testId="wp-figure-onhand"
      />
      <SummaryCard
        label={t("warehouseProduct.valuation")}
        value={
          <Span data-testid="warehouse-product-ready-value" color={figures.costKnown ? undefined : "fg.subtle"}>
            {stockValue}
          </Span>
        }
        line={
          figures.unknownCostUnits > 0n && figures.costKnown
            ? t("inventory.shape.unknownUnits", { n: figures.unknownCostUnits.toString() })
            : undefined
        }
        note={t("warehouseProduct.figure.valueNote")}
        noteLines={2}
        testId="wp-figure-value"
      />
      <SummaryCard
        label={t("warehouseProduct.figure.racks")}
        value={<Span data-testid="warehouse-product-racks">{figures.shelves}</Span>}
        line={figures.unplaced > 0n ? t("warehouseProduct.figure.unplaced", { n: figures.unplaced.toString() }) : undefined}
        note={t("warehouseProduct.figure.racksNote")}
        noteLines={2}
        testId="wp-figure-racks"
      />
      <SummaryCard
        label={t("warehouseProduct.lastOpname")}
        value={
          <Span
            color={countState === "overdue" ? "warning.fg" : countState === "never" ? "fg.subtle" : undefined}
            title={countState === "never" ? undefined : formatUnixDateTime(data.lastCountedUnix)}
            data-testid="warehouse-product-last-opname"
            data-state={countState}
          >
            {countState === "never" ? t("warehouseProduct.neverCounted") : formatUnixDateShort(data.lastCountedUnix)}
          </Span>
        }
        line={
          countState === "never"
            ? undefined
            : daysSinceUnix(data.lastCountedUnix) === 0
              ? t("warehouseProduct.figure.countedToday")
              : t("warehouseProduct.figure.daysAgo", { count: daysSinceUnix(data.lastCountedUnix) })
        }
        note={t("warehouseProduct.figure.countedNote")}
        noteLines={2}
        testId="wp-figure-counted"
      />
    </SummaryStrip>
  );

  /** A section card, keyed by its entry in `sections.ts` — its id, icon and title come from there. */
  const section = (key: WarehouseProductSectionKey, children: ReactNode, description?: ReactNode) => {
    const entry = warehouseProductSection(key);

    return (
      <Section
        id={warehouseProductSectionDomId(key)}
        icon={entry.icon}
        title={t(entry.titleKey)}
        description={description}
        testId={`wp-section-${key}`}
      >
        {children}
      </Section>
    );
  };

  // ── RAK — where it sits now, and when each shelf last moved: an overdue count flags the shelf (the old Placement tab). A
  // rack is a pill with its name (a-rack-is-a-pill-with-the-rack-icon), the unplaced pile one in the warning tone; the
  // last count is its badge (last-opname-is-a-badge). A phone reads each shelf as a block. ─────────────────────────────
  const rackPill = (r: RackLine) =>
    r.rackId === 0n ? (
      <RackPill label={t("racks.select.unplaced")} rackCode="" warning testId={`wp-rack-${r.rackId}`} />
    ) : (
      <RackPill label={r.code} name={r.name} keepName testId={`wp-rack-${r.rackId}`} />
    );
  const when = (unix: bigint) => (unix > 0n ? formatUnixDateShort(unix) : "—");

  const racksBody =
    data.racks.length === 0 ? (
      <EmptyHint size="sm" icon={Package} title={t("warehouseProduct.noStock")} testId="wp-placement-empty" />
    ) : isMobile ? (
      <Stack gap="0" separator={<StackSeparator />} data-testid="wp-placement-table">
        {data.racks.map((r) => (
          <Stack key={r.rackId.toString()} gap="1" py="2" data-testid={`wp-placement-${r.rackId}`}>
            <HStack justify="space-between" gap="2">
              {rackPill(r)}
              <Text fontWeight="bold">{t("products.stat.pcs", { n: r.onHand.toString() })}</Text>
            </HStack>
            <HStack justify="space-between" gap="2" fontSize="sm" color="fg.muted">
              <Text>
                {t("warehouseProduct.lastOut")} {when(r.lastOutUnix)} · {t("warehouseProduct.lastIn")} {when(r.lastInUnix)}
              </Text>
              <LastCountBadge unix={r.lastOpnameUnix} testId={`wp-placement-opname-${r.rackId}`} />
            </HStack>
          </Stack>
        ))}
      </Stack>
    ) : (
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" css={ENDS_BARE} data-testid="wp-placement-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("warehouseProduct.place")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.onHand")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseProduct.lastOut")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseProduct.lastIn")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseProduct.lastOpnameCol")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {data.racks.map((r) => (
              <Table.Row key={r.rackId.toString()} data-testid={`wp-placement-${r.rackId}`}>
                <Table.Cell>{rackPill(r)}</Table.Cell>
                <Table.Cell textAlign="end" fontWeight="bold">
                  {r.onHand.toString()}
                </Table.Cell>
                <Table.Cell whiteSpace="nowrap">{when(r.lastOutUnix)}</Table.Cell>
                <Table.Cell whiteSpace="nowrap">{when(r.lastInUnix)}</Table.Cell>
                <Table.Cell>
                  <LastCountBadge unix={r.lastOpnameUnix} testId={`wp-placement-opname-${r.rackId}`} />
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  const racks = section("racks", racksBody, t("warehouseProduct.section.racksLine"));

  // ── BATCH — its deliveries as cost layers, each with its frozen cost and its lifecycle (Arrived = Damaged + Used +
  // Ready), its expiry amber when near (the old Batches tab). ──────────────────────────────────────────────────────────
  const expiry = (b: BatchLine) =>
    b.expiresOnUnix > 0n ? (
      <Text as="span" color={isExpiringSoon(b.expiresOnUnix) ? "warning.fg" : undefined} title={formatUnixDate(b.expiresOnUnix)}>
        {formatUnixDateShort(b.expiresOnUnix)}
      </Text>
    ) : (
      "—"
    );
  const delivery = (b: BatchLine) => (
    <>
      <Text as="span" fontWeight="bold">
        #{b.deliveryId.toString()}
      </Text>
      {b.receiptNo && (
        <Text as="span" color="fg.subtle" ml="1">
          {b.receiptNo}
        </Text>
      )}
    </>
  );

  const batchesBody =
    data.batches.length === 0 ? (
      <EmptyHint size="sm" icon={Package} title={t("warehouseProduct.noBatches")} testId="wp-batches-empty" />
    ) : isMobile ? (
      <Stack gap="0" separator={<StackSeparator />} data-testid="wp-batches-table">
        {data.batches.map((b) => (
          <Stack key={b.id.toString()} gap="1" py="2" data-testid={`wp-batch-${b.deliveryId}`}>
            <HStack justify="space-between" gap="2">
              <Text>{delivery(b)}</Text>
              <Text fontWeight="bold">
                {t("warehouseProduct.ready")} {b.ready.toString()}
              </Text>
            </HStack>
            <Text fontSize="sm" color="fg.muted">
              {t("warehouseProduct.arrived")} {b.arrived.toString()} · {t("warehouseProduct.damaged")} {b.damaged.toString()} ·{" "}
              {t("warehouseProduct.used")} {b.used.toString()}
            </Text>
            <HStack justify="space-between" gap="2" fontSize="sm">
              <Text>{money(b.costKnown, b.lineCost)}</Text>
              <Text color="fg.muted">
                {t("warehouseProduct.expiring")} {expiry(b)}
              </Text>
            </HStack>
          </Stack>
        ))}
      </Stack>
    ) : (
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" css={ENDS_BARE} data-testid="wp-batches-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("warehouseProduct.delivery")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.arrived")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.damaged")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.used")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.ready")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.lineCost")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseProduct.expiring")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {data.batches.map((b) => (
              <Table.Row key={b.id.toString()} data-testid={`wp-batch-${b.deliveryId}`}>
                <Table.Cell whiteSpace="nowrap">{delivery(b)}</Table.Cell>
                <Table.Cell textAlign="end">{b.arrived.toString()}</Table.Cell>
                <Table.Cell textAlign="end">{b.damaged.toString()}</Table.Cell>
                <Table.Cell textAlign="end">{b.used.toString()}</Table.Cell>
                <Table.Cell textAlign="end" fontWeight="bold">
                  {b.ready.toString()}
                </Table.Cell>
                <Table.Cell textAlign="end" whiteSpace="nowrap">
                  {money(b.costKnown, b.lineCost)}
                </Table.Cell>
                <Table.Cell whiteSpace="nowrap">{expiry(b)}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  const batches = section("batches", batchesBody, t("warehouseProduct.section.batchesLine"));

  // ── HARGA MODAL — the stock's value by cost layer: each delivery froze its own cost, so the value is their sum, not
  // on-hand × one price (the old Prices tab). Unknown is said, never 0 (#74). The total is the table's footer. ──────────
  const costBody =
    data.layers.length === 0 ? (
      <EmptyHint size="sm" icon={Package} title={t("warehouseProduct.noStock")} testId="wp-prices-empty" />
    ) : isMobile ? (
      <Stack gap="0" separator={<StackSeparator />} data-testid="wp-prices-table">
        {data.layers.map((l, i) => (
          <HStack key={i} justify="space-between" gap="2" py="2" fontSize="sm">
            <Text color="fg.muted">
              {money(l.costKnown, l.unitCost)} × {l.onHand.toString()}
            </Text>
            <Text fontWeight="bold">{money(l.costKnown, l.amount)}</Text>
          </HStack>
        ))}
        <HStack justify="space-between" gap="2" py="2" data-testid="warehouse-product-valuation">
          <Text fontWeight="bold">{t("warehouseProduct.valuation")}</Text>
          <Text fontWeight="bold">{stockValue}</Text>
        </HStack>
      </Stack>
    ) : (
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="wp-prices-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("warehouseProduct.unitCost")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.onHand")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseProduct.amount")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {data.layers.map((l, i) => (
              <Table.Row key={i}>
                <Table.Cell>{money(l.costKnown, l.unitCost)}</Table.Cell>
                <Table.Cell textAlign="end">{l.onHand.toString()}</Table.Cell>
                <Table.Cell textAlign="end">{money(l.costKnown, l.amount)}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
          <Table.Footer>
            <Table.Row>
              <Table.Cell fontWeight="bold">{t("warehouseProduct.valuation")}</Table.Cell>
              <Table.Cell textAlign="end" fontWeight="bold">
                {figures.onHand.toString()}
              </Table.Cell>
              <Table.Cell textAlign="end" fontWeight="bold" data-testid="warehouse-product-valuation">
                {stockValue}
              </Table.Cell>
            </Table.Row>
          </Table.Footer>
        </Table.Root>
      </Box>
    );
  const cost = section("cost", costBody, t("warehouseProduct.section.costLine"));

  // ── THE TWO LEDGERS — every movement here, filterable by batch; and the put-aways and the moves between racks,
  // filterable by rack and batch (the old Stock History and Placement History tabs). The filters span the card
  // (a-section-cards-filter-spans-the-card); the kind a badge (a-stock-ledgers-kind-is-a-badge), the rack a pill. ────────
  // A ledger's table scrolls sideways in its own box where the column is narrower than its rows (a 1024 screen beside the
  // open sidebar) — as Rak's, Batch's and Harga Modal's do — never past the page's edge.
  const ledger = (movements: MovementRow[], testId: string) => (
    <Box overflowX="auto" w="full" maxW="full" minW="0">
      <MovementTable
        movements={movements}
        testId={testId}
        columns={["by", "batch", "place"]}
        actorNames={data.actorNames}
        rackLabel={rackLabel}
        rackName={rackName}
        rackPill
        kindBadge
        endsBare
        afterLabel={t("warehouseProduct.after")}
        emptyText={t("warehouseProduct.noMovements")}
        emptyIcon={History}
      />
    </Box>
  );

  const historySection = section(
    "history",
    <Stack gap="card">
      <FilterSelect
        label={t("warehouseProduct.batch")}
        value={historyBatch}
        onChange={setHistoryBatch}
        testId="wp-history-batch-filter"
        allLabel={t("warehouseProduct.allBatches")}
        options={batchOptions}
      />
      {ledger(history, "wp-history")}
    </Stack>,
    t("warehouseProduct.section.historyLine"),
  );

  const placementHistorySection = section(
    "placementHistory",
    <Stack gap="card">
      <Grid templateColumns={isMobile ? "minmax(0, 1fr)" : "minmax(0, 4fr) minmax(0, 3fr)"} gap={isMobile ? "2" : "card"}>
        <FilterSelect
          label={t("warehouseProduct.rack")}
          value={phRack}
          onChange={setPhRack}
          testId="wp-ph-rack-filter"
          allLabel={t("warehouseProduct.allRacks")}
          options={phRackIds.map((id) => ({ value: id.toString(), label: rackLabel(id) }))}
        />
        <FilterSelect
          label={t("warehouseProduct.batch")}
          value={phBatch}
          onChange={setPhBatch}
          testId="wp-ph-batch-filter"
          allLabel={t("warehouseProduct.allBatches")}
          options={batchOptions}
        />
      </Grid>
      {ledger(placementHistory, "wp-placement-history")}
    </Stack>,
    t("warehouseProduct.section.placementHistoryLine"),
  );

  // ── INFO — the record's facts the figures do not carry: what is on its way here, and the last order and delivery
  // (the old Info tab's rest — its owner is the subject card's, its on hand, value and count the figures'). Label over
  // value (a-detail-info-is-label-over-value). ─────────────────────────────────────────────────────────────────────────
  const ref = (r: RecordRef | null, testId: string) =>
    r ? (
      <Text as="span" data-testid={testId}>
        #{r.id.toString()}
        <Text as="span" fontWeight="normal" color="fg.muted" ms="1.5">
          {formatUnixDateShort(r.unix)}
        </Text>
      </Text>
    ) : (
      <Text as="span" data-testid={testId}>
        {t("warehouseProduct.none")}
      </Text>
    );

  const info = section(
    "info",
    <Stack gap="4" separator={<StackSeparator />}>
      <InfoFact label={t("warehouseProduct.incoming")}>
        <Text as="span" data-testid="warehouse-product-incoming">
          {t("products.stat.pcs", { n: data.incoming.toString() })}
        </Text>
      </InfoFact>
      <InfoFact label={t("warehouseProduct.lastOrder")}>{ref(data.lastOrder, "warehouse-product-last-order")}</InfoFact>
      <InfoFact label={t("warehouseProduct.lastRestock")}>{ref(data.lastRestock, "warehouse-product-last-restock")}</InfoFact>
      <InfoFact label={t("warehouseProduct.lastOpname")}>
        <Text as="span" data-testid="warehouse-product-last-opname-full">
          {data.lastCountedUnix > 0n ? formatUnixDateTime(data.lastCountedUnix) : t("warehouseProduct.neverCounted")}
        </Text>
      </InfoFact>
    </Stack>,
  );

  // THE PAGE ARRIVES IN ORDER (every-page-arrives-in-order) — each block one step after the one above it.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box minW="0" {...enterStep(step)} data-testid={testId}>
      {node}
    </Box>
  );

  return (
    // NO GAP OVER THE HEADING (a-detail-heading-starts-at-the-gutter): the strip sits outside the gapped stack.
    <Box data-testid="warehouse-product-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {/* THE STICKY STRIP — the title bar, drawn over the page once the heading has gone behind it. On a phone NO SECTION
          CHIPS (a-phone-detail-page-has-no-section-chips): the bar alone sticks, at the top. */}
      <ProductStickyStrip prefix="warehouse-product" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
        {titleRow(true)}
      </ProductStickyStrip>

      <Grid templateColumns={isMobile ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"} gap="section" alignItems="start">
        {!isMobile && (
          <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)" {...enterStep(0)}>
            <SectionNav sections={navSections} ariaLabel={t("warehouseProduct.navLabel")} active={active} onSelect={scrollTo} />
          </Box>
        )}

        <Stack gap="section" minW="0" w="full">
          {arrives(0, heading, "wp-enter-heading")}
          {arrives(1, figureStrip, "wp-enter-figures")}
          {wide ? (
            <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start" minW="0">
              {arrives(2, racks, "wp-enter-racks")}
              {/* Beside Rak, so it arrives with it — still the nav's last (info-is-the-last-section). */}
              {arrives(2, info, "wp-enter-info")}
            </Grid>
          ) : (
            arrives(2, racks, "wp-enter-racks")
          )}
          {arrives(3, batches, "wp-enter-batches")}
          {arrives(4, cost, "wp-enter-cost")}
          {arrives(5, historySection, "wp-enter-history")}
          {arrives(6, placementHistorySection, "wp-enter-placement-history")}
          {!wide && arrives(7, info, "wp-enter-info")}
        </Stack>
      </Grid>

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Box>
  );
}

// A labelled filter dropdown, "All" first — a filter over the rows in view, so a NativeSelect, as the tabs had it; the
// card's full width (a-section-cards-filter-spans-the-card).
function FilterSelect({
  label,
  value,
  onChange,
  testId,
  allLabel,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  testId: string;
  allLabel: string;
  options: { value: string; label: string }[];
}) {
  return (
    <Field.Root>
      <Field.Label>{label}</Field.Label>
      <NativeSelect.Root>
        <NativeSelect.Field value={value} data-testid={testId} onChange={(e) => onChange(e.target.value)}>
          <option value="">{allLabel}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Field.Root>
  );
}
