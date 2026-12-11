import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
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
import { ArrowLeft, ClipboardList } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { toaster } from "../../components/feedback/Toaster";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import {
  bulkPickAnswerOf,
  bulkPickIdsOf,
  groupByOrder,
  groupByProduct,
} from "../../features/picking/bulkPick";
import { useBulkPick } from "../../features/picking/queries";
import { ScanHint } from "../../features/picking/ScanHint";
import { useScannerEvents } from "../../features/picking/useScannerEvents";
import { useOrderStatusChange } from "../../features/orders/queries";
import { OrderTitleRow } from "../../features/orders/OrderTitleRow";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { useProductsByIds } from "../../features/products/queries";
import { useRacks } from "../../features/racks/queries";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { enterStep } from "../../lib/motion";
import { oneOfCodec, useUrlState } from "../../lib/urlState";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { PickDetails } from "./components/PickDetails";
import { PickOrderList, type PickOrderEntry } from "./components/PickOrderList";
import { PickAwbCard } from "./components/PickAwbCard";
import { PickProductCard } from "./components/PickProductCard";
import { type PickView, PickViewSwitch } from "./components/PickViewSwitch";
import { PickStateBadge, pickStateOf } from "./components/pickParts";
import { type PickPair, usePickCounts } from "../../features/picking/usePickCounts";

const VIEW_CODEC = oneOfCodec<PickView>(["product", "awb"]);

/** The one order of `/outbound/warehouse-orders/:orderId`, or none when the segment is not a whole number. */
function idsOfParam(raw: string): bigint[] {
  if (!/^\d+$/.test(raw)) return [];
  const id = BigInt(raw);
  return id > 0n ? [id] : [];
}

// THE PICK PAGE — ONE PAGE FOR ANY NUMBER OF ORDERS (the-pick-page-takes-any-number-of-orders): it replaced both the bulk
// pick list and the one order's pick page.
//
//   /outbound/warehouse-orders/pick?ids=103,104   the list's and a row's Ambil Pesanan, the order's page
//   /outbound/warehouse-orders/103                one order — the address Scan Label opens (scan-label-opens-the-pick-page)
//
// THE SHAPE (owner, 2026-12-01 — *"progress taruh atasnya summary tanpa card dan tanpa action … summary isinya cuma
// total, picked hijau, remaining, unplaced … productsnya bagi jadi card … di kanan ada card kecil … di bawahnya baru list
// ordernya"*):
//
//   ←  Daftar Ambil
//   Proses ambil                       2 / 6 item [Sebagian]        ┌ ⓘ Detail Sesi                       ┐
//   (▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░)                                 │ Pesanan 3 · Produk 3 · Rak 3         │
//   [Total 6] [Sudah diambil 2] [Sisa 4] [Tanpa rak 2]               ┌ Pesanan                              ┐
//   Produk                               (Produk | Per AWB)         │ ☑ #101  AWB …           4 / 4 Diambil │
//   Daftar produk yang harus diambil pada sesi kali ini              │ [ Tandai 1 Pesanan Sudah Diambil ]   │
//   ┌ ((▣)) Scan QR code pada produk untuk mengisi otomatis, … ┐     the scan's hint, its icon pulsing
//   ┌ [img] Kaos Polos Hitam — M              1 / 4 [Sebagian] ┐
//   │ (▦ A-01-1 ×1) (▦ A-01-2 ×1) (▦ B-02-1 ×2)   [−][+][Penuhi] │
//
// THE COUNT (a-product-is-fulfilled-by-scan-or-by-hand) is the page's, per order × product: a scanner is heard without a
// field, a card's − + and Penuhi count by hand, and every count says where it stands — Menunggu, Sebagian, Diambil.
// Nothing is saved until an order is marked picked (the-item-scans-live-on-the-page). AN ORDER IS MARKED PICKED BY ITS
// BOX (checked-orders-are-marked-picked) — tickable once every product of it is fulfilled — and the button under the
// order list. An order not Dikonfirmasi is listed and left out of the walk. A monitoring team reads the walk: no count,
// no box.
export function WarehouseOrderPickPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const ids = useMemo(
    () => (orderId !== undefined ? idsOfParam(orderId) : bulkPickIdsOf(location.search)),
    [orderId, location.search],
  );

  // Keyed by its orders: another set of orders never inherits a count. `own` — the one order's own address, the only one
  // that names its record in the browser tab.
  return <PickPage key={ids.join(",")} ids={ids} own={orderId !== undefined} />;
}

function PickPage({ ids, own }: { ids: bigint[]; own: boolean }) {
  const { current } = useTeam();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its tab and filters,
  // or the order's page; by a scan or a link, the list. Read once: the view's own writes replace the address.
  const [backTo] = useState(() => cameFrom(location) ?? "/outbound/warehouse-orders");
  const [view, setView] = useUrlState<PickView>("view", "product", VIEW_CODEC);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  // The lines and their racks (`query`, committed together) — and the lines alone the moment they answer (`ahead`, #328),
  // for what needs only their ids: the products' pictures below.
  const { query, ahead } = useBulkPick({ warehouseId, ids });
  // The racks' NAMES under their codes — the warehouse's RackList, one cache entry every screen naming a rack shares.
  const racks = useRacks({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined });
  const rackNames = useMemo(() => new Map((racks.data ?? []).map((rack) => [rack.id.toString(), rack.name])), [racks.data]);
  const moveMutation = useOrderStatusChange();
  // The two columns where there is room beside the sidebar — Chakra's `xl`, as the order and batch pages.
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;

  // ── What the page reads, worked out once. ────────────────────────────────────────────────────────────────────────
  const answer = useMemo(
    () => (query.data ? bulkPickAnswerOf(query.data.orders, query.data.locations) : undefined),
    [query.data],
  );
  const orderPicks = useMemo(() => (answer ? groupByOrder(answer) : []), [answer]);
  const pickablePicks = useMemo(
    () => orderPicks.filter((pick) => pick.order.status === OrderStatus.PROCESSED),
    [orderPicks],
  );
  const products = useMemo(
    () => (answer ? groupByProduct({ orders: pickablePicks.map((pick) => pick.order), locations: answer.locations }) : []),
    [answer, pickablePicks],
  );
  // One count per order × product — what both views and the order list read.
  const pairs = useMemo<PickPair[]>(
    () =>
      pickablePicks.flatMap((pick) =>
        pick.lines.map((line) => ({
          orderId: pick.order.id,
          productId: line.productId,
          productCode: line.productCode,
          name: line.name,
          need: line.quantity,
        })),
      ),
    [pickablePicks],
  );
  const counts = usePickCounts(pairs, query.data?.codes);
  // THE PICTURES — the lines carry none, so the page looks every product up in ONE batched ProductByIds, as the order's
  // page and Accept Return do (a-product-line-shows-its-picture). Asked from `ahead` — the products of the Dikonfirmasi
  // orders, the cards' very set — so it goes out beside the racks, not after them (#328); the ids are sorted in the key,
  // so the committed answer asks nothing again.
  const coverIds = useMemo(
    () =>
      (ahead ?? [])
        .filter((order) => order.status === OrderStatus.PROCESSED)
        .flatMap((order) => order.lines.map((line) => line.productId)),
    [ahead],
  );
  const covers = useProductsByIds({ teamId: warehouseId, productIds: coverIds }).data;
  const writer = current ? canWrite(current) : false;
  const scanning = writer && pairs.length > 0;
  useScannerEvents(counts.scan, scanning);
  const stick = useStickyTitle(answer !== undefined, isMobile);
  // THE TAB NAMES THE ORDER (the-browser-tab-names-the-page-and-its-record) — on its own address only, by its number as
  // the order list below reads it, once loaded; the section alone while it loads, fails or is not this building's. The
  // many-orders pick list (/pick) names no record.
  const ownOrder = own && isWarehouse && !query.isError ? orderPicks[0]?.order : undefined;
  usePageTitle({ record: ownOrder ? `#${ownOrder.id.toString()}` : undefined });

  const back = () => navigate(backTo);

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("bulkPick.title")}</Heading>
        <Text color="fg.muted" data-testid={current ? "pick-order-not-warehouse" : "pick-order-no-team"}>
          {t(current ? "picking.warehouseOnly" : "picking.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The page's shape while the orders load (motion-is-small-quick-and-shared).
  if (query.isPending && ids.length > 0) {
    return <ListSkeleton heading rows={3} testId="pick-order-loading" />;
  }

  const progressLine = t("warehousePick.progress.value", { done: counts.picked, total: counts.total });

  // THE TITLE ROW — back and the page's name, nothing else (owner: *"badge di header tidak perlu"*). The bar that sticks
  // carries the progress under the name.
  const titleRow = (stuck: boolean) => (
    <OrderTitleRow
      prefix="pick-order"
      stuck={stuck}
      title={t("bulkPick.title")}
      subtitle={stuck && scanning ? progressLine : undefined}
      backLabel={t("picking.detail.back")}
      onBack={back}
    />
  );

  if (query.isError) {
    return (
      <Stack gap="section">
        {titleRow(false)}
        <Text color="error.fg" data-testid="pick-order-error">
          {rpcError(query.error)}
        </Text>
      </Stack>
    );
  }

  // No order of this building among the ids — or none asked: say so, with the way back.
  if (orderPicks.length === 0) {
    return (
      <Stack gap="section">
        {titleRow(false)}
        <EmptyHint
          icon={ClipboardList}
          title={t(ids.length === 0 ? "bulkPick.empty.title" : "warehousePick.notFound.title")}
          description={t(ids.length === 0 ? "bulkPick.empty.hint" : "warehousePick.notFound.hint")}
          action={
            <Button size="xs" variant="outline" data-testid="pick-order-empty-back" onClick={back}>
              <Icon as={ArrowLeft} boxSize="4" />
              {t("picking.detail.back")}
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

  // ── ORDERS — fulfilled per order; the box is tickable once it is, the list's button marks the ticked ones picked. ──
  const entries: PickOrderEntry[] = orderPicks.map((pick) => ({
    order: pick.order,
    have: counts.orderHave(pick.order.id),
    need: pick.units,
    done: pick.order.status === OrderStatus.PROCESSED && counts.orderDone(pick.order.id),
  }));
  const ticked = entries.filter((entry) => entry.done && checked.has(entry.order.id.toString()));

  const toggle = (orderId: bigint) =>
    setChecked((prev) => {
      const next = new Set(prev);
      const key = orderId.toString();
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleAll = () => {
    const ready = entries.filter((entry) => entry.done).map((entry) => entry.order.id.toString());
    setChecked((prev) => (ready.every((id) => prev.has(id)) ? new Set() : new Set(ready)));
  };

  // MARK THE TICKED ORDERS PACKED — one OrderStatusChange (checked-orders-are-marked-picked; the status reads Dikemas,
  // the-picked-step-reads-dikemas, and is `packed` inside, the-picked-status-is-renamed-packed-inside-too). A second person's move on the
  // same order is refused by the server and said; the moved ones are counted.
  async function setPicked() {
    if (warehouseId === undefined || ticked.length === 0) return;

    try {
      const results = await moveMutation.mutateAsync({
        teamId: warehouseId,
        orderIds: ticked.map((entry) => entry.order.id),
        to: OrderStatus.PACKED,
      });
      const moved = results.filter((result) => result.moved).length;
      const refused = results.filter((result) => !result.moved);

      if (moved > 0) toaster.create({ type: "success", title: t("warehousePick.toast.packed", { count: moved }) });
      if (refused.length > 0) {
        toaster.create({
          type: "error",
          title: t("picking.toast.stepFailed"),
          description: refused.map((result) => result.refusedReason).filter(Boolean).join(" · "),
        });
      }
      setChecked(new Set());
    } catch (err) {
      toaster.create({ type: "error", title: t("picking.toast.stepFailed"), description: rpcError(err) });
    }
  }

  // ── PROGRESS — above the summary, no card and no action: the work's name on the left, n / total on the right with its
  // state beside it — the same three a card says, and no sentence when it is all taken (owner: *"Semua produk sudah
  // terpenuhi tidak perlu, jadikan saja badge di sebelah n/n item, sama kaya card ada waiting sama partial"*). ──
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

  // ── SUMMARY — total, picked in green, remaining, and the units with no rack in the warning tone. ──
  const summary = (
    <SummaryStrip testId="pick-summary">
      <SummaryCard
        emphasis
        label={t("warehousePick.summary.total")}
        value={<Span data-testid="pick-summary-total">{counts.total}</Span>}
        note={t("warehousePick.summary.totalNote")}
        testId="pick-summary-total-card"
      />
      <SummaryCard
        label={t("warehousePick.summary.picked")}
        value={
          <Span color="success.fg" data-testid="pick-summary-picked">
            {counts.picked}
          </Span>
        }
        note={t("warehousePick.summary.pickedNote")}
        testId="pick-summary-picked-card"
      />
      <SummaryCard
        label={t("warehousePick.summary.remaining")}
        value={<Span data-testid="pick-summary-remaining">{remaining}</Span>}
        note={t("warehousePick.summary.remainingNote")}
        testId="pick-summary-remaining-card"
      />
      <SummaryCard
        label={t("warehousePick.summary.unplaced")}
        value={
          <Span color={unplaced > 0 ? "warning.fg" : undefined} data-testid="pick-summary-unplaced">
            {unplaced}
          </Span>
        }
        note={t("warehousePick.summary.unplacedNote")}
        testId="pick-summary-unplaced-card"
      />
    </SummaryStrip>
  );

  // ── THE CARDS — one per product, or each order's products under its AWB. ──
  const productCards =
    products.length === 0 ? (
      <EmptyHint
        icon={ClipboardList}
        title={t("warehousePick.nothing.title")}
        description={t("warehousePick.nothing.hint")}
        testId="pick-nothing"
      />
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
              caption={t("bulkPick.forOrders", { count: product.orderCount })}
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
        {pickablePicks.map((pick) => {
          const oid = pick.order.id;

          return (
            <PickAwbCard
              key={oid.toString()}
              orderId={oid}
              receiptCode={pick.order.receiptCode}
              orderHave={counts.orderHave(oid)}
              orderNeed={pick.units}
              rackNames={rackNames}
              writer={scanning}
              onStep={(pid, delta) => counts.step(pid, delta, oid)}
              onFill={(pid) => counts.fill(pid, oid)}
              lines={pick.lines.map((line) => {
                const cover = coverOf(line.productId, line.name, line.productCode);
                return {
                  productId: line.productId,
                  product: cover.product,
                  onImageClick: cover.onImageClick,
                  need: line.quantity,
                  have: counts.have(oid, line.productId),
                  racks: line.racks,
                  unrecorded: line.unrecorded,
                };
              })}
            />
          );
        })}
      </Stack>
    );

  // THE PRODUCTS, WITH WHAT THE VIEW SHOWS UNDER THE TITLE (owner: *"produk kasih sub judul"*) — and under that line, how
  // to fill them: the scan's hint in a box of its own, its icon pulsing (the-scan-hint-pulses-under-the-products-line).
  const productsBlock = (
    <Stack gap="card" data-testid="pick-products">
      <Flex align="center" justify="space-between" gap="3" wrap="wrap">
        <Stack gap="0.5" minW="0">
          <Heading size="sm">{t("warehousePick.products.title")}</Heading>
          <Text fontSize="sm" color="fg.muted" data-testid="pick-products-line">
            {t(view === "awb" ? "warehousePick.products.lineAwb" : "warehousePick.products.line")}
          </Text>
        </Stack>
        <PickViewSwitch value={view} onChange={setView} />
      </Flex>
      {scanning && <ScanHint text={t("warehousePick.products.scan")} testId="pick-scan-hint" />}
      {productCards}
    </Stack>
  );

  const details = <PickDetails orders={pickablePicks.length} products={products.length} racks={rackCount} />;
  const orderList = (
    <PickOrderList
      entries={entries}
      checked={new Set(ticked.map((entry) => entry.order.id.toString()))}
      writer={writer}
      setting={moveMutation.isPending}
      onToggle={toggle}
      onToggleAll={toggleAll}
      onSetPicked={() => void setPicked()}
      onOpen={(id) => navigate(`/outbound/warehouse-orders/${id}/detail`, { state: fromHere(location) })}
    />
  );

  // THE PAGE ARRIVES IN ORDER (every-page-arrives-in-order) — each block its own `enter`, one step after the block above.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box minW="0" {...enterStep(step)} data-testid={testId} data-enter-step={step}>
      {node}
    </Box>
  );

  const heading = <Box ref={stick.title}>{titleRow(false)}</Box>;

  return (
    <Box data-testid="pick-order-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      <ProductStickyStrip prefix="pick-order" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
        {titleRow(true)}
      </ProductStickyStrip>

      <Stack gap="section" minW="0">
        {arrives(0, heading, "pick-order-enter-heading")}

        {/* THE WORK ON THE LEFT, WHAT IT IS FOR ON THE RIGHT where there is room — the details and the orders stick beside
            the cards; in one column otherwise, the orders after the cards. A JS branch, so nothing exists twice. */}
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
                {arrives(2, orderList, "pick-order-enter-orders")}
              </Stack>
            </Box>
          </Grid>
        ) : (
          <Stack gap="section" minW="0">
            {scanning && arrives(1, progress, "pick-order-enter-progress")}
            {arrives(2, summary, "pick-order-enter-summary")}
            {arrives(3, productsBlock, "pick-order-enter-products")}
            {arrives(4, details, "pick-order-enter-details")}
            {arrives(5, orderList, "pick-order-enter-orders")}
          </Stack>
        )}
      </Stack>

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Box>
  );
}

