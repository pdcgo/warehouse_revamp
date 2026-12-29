import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Flex,
  Grid,
  Heading,
  Icon,
  Progress,
  SimpleGrid,
  Span,
  Stack,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, Boxes, CircleCheck, ClipboardList, Hourglass, MapPinOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";
import { useIsMobile } from "../../layouts/shell";
import { enterStep } from "../../lib/motion";
import { oneOfCodec, useUrlState } from "../../lib/urlState";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { OrderTitleRow } from "../orders/OrderTitleRow";
import { SummaryCard, SummaryStrip } from "../orders/SummaryCard";
import { ProductStickyStrip } from "../products/ProductTitleRow";
import { useRacks } from "../racks/queries";
import { PickDetails } from "./PickDetails";
import { type GroupHead, PickGroupCard } from "./PickGroupCard";
import { PickProductCard } from "./PickProductCard";
import { PickSourceList, type PickSourceEntry, type PickSourceWords } from "./PickSourceList";
import { type PickView, PickViewSwitch } from "./PickViewSwitch";
import { ScanHint } from "./ScanHint";
import { type PickSource, productsOf } from "./bulkPick";
import { PickStateBadge, pickStateOf } from "./pickParts";
import type { ScanCodes } from "./scanCodes";
import { type PickPair, usePickCounts } from "./usePickCounts";
import { useScannerEvents } from "./useScannerEvents";

const VIEW_CODEC = oneOfCodec<PickView>(["product", "awb"]);

/** What the page says, in the words of what is picked — orders, or transfers. */
export interface PickWords {
  /** The Back's name, said aloud, and the empty page's button. */
  back: string;
  /** A product's caption — *untuk 3 pesanan*. */
  forSources: (count: number) => string;
  /** The grouped view's name and icon, and the products' line under it. */
  group: string;
  groupIcon: LucideIcon;
  groupLine: string;
  list: PickSourceWords;
  /** Nothing asked for; asked for, but none of it this building's; none of it to pick. */
  empty: { title: string; hint: string };
  notFound: { title: string; hint: string };
  nothing: { title: string; hint: string };
}

// THE PICK PAGE'S BODY — one walk for any number of transactions, whichever they are: the orders' pick list
// (pages/warehouse-order-pick) and the transfers' (pages/warehouse-transfer-pick) differ only in what is picked, so the
// page is here once and each screen brings its data and its words.
//
// THE SHAPE (the-pick-page-takes-any-number-of-orders):
//
//   ←  Daftar Ambil
//   Proses ambil                       2 / 6 item [Sebagian]        ┌ ⓘ Detail Sesi                       ┐
//   (▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░)                                │ Pesanan 3 · Produk 3 · Rak 3         │
//   [Total 6] [Sudah diambil 2] [Sisa 4] [Tanpa rak 2]               ┌ Pesanan                              ┐
//   Produk                      (Per Produk | Per Resi & ID)        │ ☑ SP-2409-8841  Resi …       Diambil │
//   Daftar produk yang harus diambil pada sesi kali ini             │ [ Selesai Dikemas ① ]                │
//   ┌ ((▣)) Scan QR code pada produk untuk mengisi otomatis, … ┐     the scan's hint, its icon pulsing
//   ┌ [img] Kaos Polos Hitam — M              1 / 4 [Sebagian] ┐
//   │ (▦ A-01-1 ①) (▦ A-01-2 ①) (▦ B-02-1 ②)     [−][+][Penuhi] │
//
// THE COUNT (a-product-is-fulfilled-by-scan-or-by-hand) is the page's, per transaction × product: a scanner is heard
// without a field, a card's − + and Penuhi count by hand, and every count says where it stands — Menunggu, Sebagian,
// Diambil. Nothing is saved until a transaction is marked (the-item-scans-live-on-the-page). IT IS MARKED BY ITS BOX
// (checked-orders-are-marked-picked) — tickable once every product of it is fulfilled — and the button under the list.
// One that is not to pick is listed and left out of the walk. A monitoring team reads the walk: no count, no box.
export function PickListView({
  asked,
  loading,
  error,
  sources,
  codes,
  covers,
  warehouseId,
  writer,
  words,
  headOf,
  rowOf,
  marks,
  modal = false,
  setting,
  onSet,
  onOpen,
  onBack,
}: {
  /** Whether the address asks for any. */
  asked: boolean;
  loading: boolean;
  /** Why the read failed — "" when it did not. */
  error: string;
  /** The transactions read, in the asked order; undefined until they are. */
  sources: PickSource[] | undefined;
  /** Every code a product is scanned by, now and former. */
  codes: ScanCodes | undefined;
  /** The products, for their pictures. */
  covers: ReadonlyMap<string, Product> | undefined;
  warehouseId: bigint;
  writer: boolean;
  words: PickWords;
  /** What heads a transaction's card in the grouped view. */
  headOf: (id: bigint) => GroupHead;
  /** A transaction on the list — its title, the line under it, its status. */
  rowOf: (id: bigint) => Pick<PickSourceEntry, "title" | "sub" | "status">;
  /** The page's unfinished parts, under the title (features/pending). */
  marks?: ReactNode;
  /** Inside a dialog: the dialog names it and closes it, so no title row and no bar that sticks; the view is the dialog's own, never the address's. */
  modal?: boolean;
  setting: boolean;
  /** Marks these. Resolves to whether the ticks are let go — false when the whole call failed. */
  onSet: (ids: bigint[]) => Promise<boolean>;
  onOpen: (id: bigint) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [urlView, setUrlView] = useUrlState<PickView>("view", "product", VIEW_CODEC);
  const [ownView, setOwnView] = useState<PickView>("product");
  const view = modal ? ownView : urlView;
  const setView = modal ? setOwnView : setUrlView;
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  // The racks' NAMES beside their codes — the warehouse's RackList, one cache entry every screen naming a rack shares.
  const racks = useRacks({ warehouseId });
  const rackNames = useMemo(() => new Map((racks.data ?? []).map((rack) => [rack.id.toString(), rack.name])), [racks.data]);
  // The two columns where there is room beside the sidebar — Chakra's `xl`, as the order and batch pages.
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;

  // ── What the page reads, worked out once. ────────────────────────────────────────────────────────────────────────
  const picks = useMemo(() => sources ?? [], [sources]);
  const pickable = useMemo(() => picks.filter((pick) => pick.pickable), [picks]);
  const products = useMemo(() => productsOf(pickable), [pickable]);
  // One count per transaction × product — what both views and the list read.
  const pairs = useMemo<PickPair[]>(
    () =>
      pickable.flatMap((pick) =>
        pick.lines.map((line) => ({
          orderId: pick.id,
          productId: line.productId,
          productCode: line.productCode,
          name: line.name,
          need: line.quantity,
        })),
      ),
    [pickable],
  );
  const counts = usePickCounts(pairs, codes);
  const scanning = writer && pairs.length > 0;
  useScannerEvents(counts.scan, scanning);
  const stick = useStickyTitle(sources !== undefined, isMobile);

  // The page's shape while they load (motion-is-small-quick-and-shared).
  if (loading && asked) {
    return <ListSkeleton heading={!modal} rows={3} testId="pick-order-loading" />;
  }

  const progressLine = t("warehousePick.progress.value", { done: counts.picked, total: counts.total });

  // THE TITLE ROW — back and the page's name, nothing else. The bar that sticks
  // carries the progress under the name.
  const titleRow = (stuck: boolean) =>
    modal ? null : (
    <OrderTitleRow
      prefix="pick-order"
      stuck={stuck}
      title={t("bulkPick.title")}
      subtitle={stuck && scanning ? progressLine : undefined}
      backLabel={words.back}
      onBack={onBack}
    />
  );

  if (error !== "") {
    return (
      <Stack gap="section">
        {titleRow(false)}
        <Text color="error.fg" data-testid="pick-order-error">
          {error}
        </Text>
      </Stack>
    );
  }

  // None of this building among the ids — or none asked: say so, with the way back.
  if (picks.length === 0) {
    const said = asked ? words.notFound : words.empty;

    return (
      <Stack gap="section">
        {titleRow(false)}
        <EmptyHint
          icon={ClipboardList}
          title={said.title}
          description={said.hint}
          action={
            <Button size="xs" variant="outline" data-testid="pick-order-empty-back" onClick={onBack}>
              <Icon as={ArrowLeft} boxSize="4" />
              {words.back}
            </Button>
          }
          testId="pick-order-empty"
        />
      </Stack>
    );
  }

  const rackCount = new Set(
    products.flatMap((product) => product.racks.filter((rack) => rack.rackId !== 0n).map((rack) => rack.rackId.toString())),
  ).size;
  // Units with no rack to walk to — the unplaced pile and those no take recorded a rack for.
  const unplaced = products.reduce(
    (n, product) =>
      n + product.unrecorded + product.racks.filter((rack) => rack.rackId === 0n).reduce((m, rack) => m + rack.quantity, 0),
    0,
  );
  const remaining = counts.total - counts.picked;
  const pct = counts.total > 0 ? Math.round((counts.picked / counts.total) * 100) : 0;

  const coverOf = (productId: bigint, name: string, productCode: string) => {
    const product = covers?.get(productId.toString());
    const src = product?.defaultImageUrl || product?.defaultImageThumbnailUrl || "";

    return {
      product: {
        id: productId,
        name,
        productCode,
        defaultImageUrl: product?.defaultImageUrl,
        defaultImageThumbnailUrl: product?.defaultImageThumbnailUrl,
      },
      // The picture opens big — only when there is one (a-small-picture-opens-its-preview).
      onImageClick: src ? () => setPreview({ src, title: name, caption: productCode }) : undefined,
    };
  };

  // ── THE LIST — fulfilled per transaction; the box is tickable once it is, the button marks the ticked ones. ──
  const entries: PickSourceEntry[] = picks.map((pick) => ({
    ...rowOf(pick.id),
    id: pick.id,
    pickable: pick.pickable,
    have: counts.orderHave(pick.id),
    need: pick.units,
    done: pick.pickable && counts.orderDone(pick.id),
  }));
  const ticked = entries.filter((entry) => entry.done && checked.has(entry.id.toString()));

  const toggle = (id: bigint) =>
    setChecked((prev) => {
      const next = new Set(prev);
      const key = id.toString();
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleAll = () => {
    const ready = entries.filter((entry) => entry.done).map((entry) => entry.id.toString());
    setChecked((prev) => (ready.every((id) => prev.has(id)) ? new Set() : new Set(ready)));
  };

  async function setPicked() {
    if (ticked.length === 0) return;
    if (await onSet(ticked.map((entry) => entry.id))) setChecked(new Set());
  }

  // ── PROGRESS — above the summary, no card and no action: the work's name on the left, n / total on the right with its
  // state beside it — the same three a card says, and no sentence when it is all taken. ──
  const progress = (
    <Stack gap="2" data-testid="pick-progress" data-done={counts.picked} data-total={counts.total}>
      <Flex align="center" justify="space-between" gap="3">
        <Text fontWeight="bold">{t("warehousePick.progress.label")}</Text>
        <Flex align="center" gap="2">
          <Text fontWeight="bold" data-testid="pick-progress-value">
            {progressLine}
          </Text>
          {/* All of it taken keeps the id the line it replaced had (`pick-scan-complete`) — the tester's specs read it. */}
          <Span display="inline-flex" data-testid={counts.complete ? "pick-scan-complete" : undefined}>
            <PickStateBadge state={pickStateOf(counts.picked, counts.total)} testId="pick-progress-state" />
          </Span>
        </Flex>
      </Flex>
      <Progress.Root value={pct} size="sm" shape="full" colorPalette={counts.complete ? "success" : "brand"}>
        <Progress.Track>
          <Progress.Range />
        </Progress.Track>
      </Progress.Root>
      {counts.problem && (
        <Text color="error.fg" fontSize="sm" fontWeight="bold" data-testid="pick-scan-problem">
          {counts.problem}
        </Text>
      )}
    </Stack>
  );

  // ── SUMMARY — total, picked, remaining, and the units with no rack: each its colour and icon, one size of figure. ──
  const summary = (
    <SummaryStrip testId="pick-summary">
      <SummaryCard
        emphasis
        large
        icon={Boxes}
        label={t("warehousePick.summary.total")}
        value={<Span data-testid="pick-summary-total">{counts.total}</Span>}
        testId="pick-summary-total-card"
      />
      <SummaryCard
        tone="success"
        large
        icon={CircleCheck}
        label={t("warehousePick.summary.picked")}
        value={<Span data-testid="pick-summary-picked">{counts.picked}</Span>}
        testId="pick-summary-picked-card"
      />
      <SummaryCard
        tone="warning"
        large
        icon={Hourglass}
        label={t("warehousePick.summary.remaining")}
        value={<Span data-testid="pick-summary-remaining">{remaining}</Span>}
        testId="pick-summary-remaining-card"
      />
      <SummaryCard
        tone="error"
        large
        icon={MapPinOff}
        label={t("warehousePick.summary.unplaced")}
        value={<Span data-testid="pick-summary-unplaced">{unplaced}</Span>}
        testId="pick-summary-unplaced-card"
      />
    </SummaryStrip>
  );

  // ── THE CARDS — one per product, or each transaction's products under its head. ──
  const productCards =
    products.length === 0 ? (
      <EmptyHint icon={ClipboardList} title={words.nothing.title} description={words.nothing.hint} testId="pick-nothing" />
    ) : view === "product" ? (
      <SimpleGrid columns={{ base: 1, "2xl": 2 }} gap="card" data-testid="pick-list-table" data-layout="products">
        {products.map((product) => {
          const pid = product.productId;
          const cover = coverOf(pid, product.name, product.productCode);

          return (
            <PickProductCard
              key={pid.toString()}
              product={cover.product}
              onImageClick={cover.onImageClick}
              need={product.total}
              have={counts.productHave(pid)}
              racks={product.racks}
              unrecorded={product.unrecorded}
              rackNames={rackNames}
              caption={words.forSources(product.orderCount)}
              writer={scanning}
              onStep={(delta) => counts.step(pid, delta)}
              onFill={() => counts.fill(pid)}
              testIds={{
                card: `pick-line-${pid}`,
                count: `pick-scan-line-${pid}`,
                state: `pick-line-state-${pid}`,
                inc: `pick-line-inc-${pid}`,
                dec: `pick-line-dec-${pid}`,
                fill: `pick-line-fill-${pid}`,
                rack: (rackId) => `pick-shelf-${pid}-${rackId}`,
                noRack: `pick-line-noshelf-${pid}`,
              }}
            />
          );
        })}
      </SimpleGrid>
    ) : (
      <Stack gap="card" data-testid="pick-list-table" data-layout="awb">
        {pickable.map((pick) => (
          <PickGroupCard
            key={pick.id.toString()}
            id={pick.id}
            head={headOf(pick.id)}
            have={counts.orderHave(pick.id)}
            need={pick.units}
            rackNames={rackNames}
            writer={scanning}
            onStep={(pid, delta) => counts.step(pid, delta, pick.id)}
            onFill={(pid) => counts.fill(pid, pick.id)}
            lines={pick.lines.map((line) => {
              const cover = coverOf(line.productId, line.name, line.productCode);
              return {
                productId: line.productId,
                product: cover.product,
                onImageClick: cover.onImageClick,
                need: line.quantity,
                have: counts.have(pick.id, line.productId),
                racks: line.racks,
                unrecorded: line.unrecorded,
              };
            })}
          />
        ))}
      </Stack>
    );

  // THE PRODUCTS, WITH WHAT THE VIEW SHOWS UNDER THE TITLE — and under that line, how
  // to fill them: the scan's hint in a box of its own, its icon pulsing (the-scan-hint-pulses-under-the-products-line).
  const productsBlock = (
    <Stack gap="card" data-testid="pick-products">
      <Flex align="center" justify="space-between" gap="3" wrap="wrap">
        <Stack gap="0.5" minW="0">
          <Heading size="sm">{t("warehousePick.products.title")}</Heading>
          <Text fontSize="sm" color="fg.muted" data-testid="pick-products-line">
            {view === "awb" ? words.groupLine : t("warehousePick.products.line")}
          </Text>
        </Stack>
        <PickViewSwitch value={view} onChange={setView} groupLabel={words.group} groupIcon={words.groupIcon} />
      </Flex>
      {scanning && <ScanHint text={t("warehousePick.products.scan")} testId="pick-scan-hint" />}
      {productCards}
    </Stack>
  );

  const details = (
    <PickDetails sources={pickable.length} sourcesLabel={words.list.title} products={products.length} racks={rackCount} />
  );
  const list = (
    <PickSourceList
      entries={entries}
      words={words.list}
      checked={new Set(ticked.map((entry) => entry.id.toString()))}
      writer={writer}
      setting={setting}
      onToggle={toggle}
      onToggleAll={toggleAll}
      onSetPicked={() => void setPicked()}
      onOpen={onOpen}
    />
  );

  // THE PAGE ARRIVES IN ORDER (every-page-arrives-in-order) — each block its own `enter`, one step after the block above.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box minW="0" {...enterStep(step)} data-testid={testId} data-enter-step={step}>
      {node}
    </Box>
  );

  const heading = modal ? null : <Box ref={stick.title}>{titleRow(false)}</Box>;

  return (
    <Box data-testid="pick-order-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {!modal && (
        <ProductStickyStrip prefix="pick-order" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
          {titleRow(true)}
        </ProductStickyStrip>
      )}

      <Stack gap="section" minW="0">
        {heading && arrives(0, heading, "pick-order-enter-heading")}
        {marks}

        {/* THE WORK ON THE LEFT, WHAT IT IS FOR ON THE RIGHT where there is room — the details and the list stick beside
            the cards; in one column otherwise, the list after the cards. A JS branch, so nothing exists twice. */}
        {wide ? (
          <Grid templateColumns="minmax(0, 1fr) 22rem" gap="section" alignItems="start">
            <Stack gap="section" minW="0">
              {scanning && arrives(1, progress, "pick-order-enter-progress")}
              {arrives(2, summary, "pick-order-enter-summary")}
              {arrives(3, productsBlock, "pick-order-enter-products")}
            </Stack>
            <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
              <Stack gap="section">
                {arrives(1, details, "pick-order-enter-details")}
                {arrives(2, list, "pick-order-enter-orders")}
              </Stack>
            </Box>
          </Grid>
        ) : (
          <Stack gap="section" minW="0">
            {scanning && arrives(1, progress, "pick-order-enter-progress")}
            {arrives(2, summary, "pick-order-enter-summary")}
            {arrives(3, productsBlock, "pick-order-enter-products")}
            {arrives(4, details, "pick-order-enter-details")}
            {arrives(5, list, "pick-order-enter-orders")}
          </Stack>
        )}
      </Stack>

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Box>
  );
}
