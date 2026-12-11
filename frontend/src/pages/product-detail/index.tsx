import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { fromHere } from "../../lib/cameFrom";
import {
  Badge,
  Box,
  Button,
  Grid,
  Heading,
  HStack,
  Icon,
  Stack,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { Archive, ArrowLeft, PackagePlus, Pencil, RotateCcw, ShoppingCart, Trash2 } from "lucide-react";
import { rpcError } from "../../api/clients";
import { CompactActions } from "../../components/chrome/CompactActions";
import { Fact, Section } from "../../components/chrome/DetailSection";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useScopedPath } from "../../features/team/RootTeamScope";
import { useTeams, useTeamsByIds } from "../../features/teams/queries";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import {
  useArchiveProduct,
  useProductActivity,
  useProductDerived,
  useProductDetail,
  useDeleteProduct,
  useUnarchiveProduct,
  useSetProductLock,
  useSetProductResearch,
} from "../../features/products/queries";
import { writesProducts } from "../../features/products/tags/productTags";
import { ProductLockControl, totalReadyOfAnswer } from "../../features/products/ProductLock";
import { pathToRoot } from "../../features/categories/categoryTree";
import { STALE_STOCK_DAYS, daysAgo } from "../../features/products/stockAge";
import type { OwnerStockRow } from "../../features/products/adapt";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";
import { formatUnixDate } from "../../lib/datetime";
import { formatMarkup, withMarkup } from "../../lib/markup";
import { formatRupiah, formatRupiahRange } from "../../lib/money";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { FigureRows, type FigureRow } from "../../features/products/FigureRows";
import { ProductStickyStrip, ProductTitleRow } from "../../features/products/ProductTitleRow";
import { StockHighlight } from "../../features/products/StockHighlight";
import { DailySection } from "../../features/products/DailySection";
import { DerivedSection } from "../../features/products/DerivedSection";
import { HistorySection } from "../../features/products/HistorySection";
import { ProductGallery } from "../../features/products/ProductGallery";
import { orderFormFor, restockFormFor } from "../../features/products/presetProduct";
import { type StartKind, StartFormDialog } from "../../features/products/StartFormDialog";
import { SuppliersSection } from "../../features/products/SuppliersSection";
import { WarehouseFilter, WarehouseNote } from "../../features/products/WarehouseLens";
// The Riwayat Produk card (#150) — the product's history lines, for whoever reads them (`readsProductHistory`).
import { readsProductHistory } from "../../features/products/productLogs";
import { ProductTagsBox } from "../../features/products/tags/ProductTagsBox";
import { tagsOfProduct } from "../../features/products/tags/productTags";
import { useProductTags } from "../../features/products/tags/tagQueries";
import { BATCH_SECTION_FLOOR_PX, BatchSection } from "./components/BatchSection";
import { PriceSection } from "./components/PriceSection";
import { ProductLogSection } from "./components/ProductLogSection";
import { ResearchSwitch } from "./components/ResearchSwitch";
import { WhenOrNever } from "./components/parts";
import {
  PRODUCT_MAIN_SECTIONS,
  PRODUCT_SECTIONS,
  WAREHOUSE_TABS,
  productSection,
  productSectionDomId,
  sectionKeysFor,
} from "./sections";
import type { ProductSectionKey, WarehouseTab } from "./sections";

/** A cost range, said once — one price when every unit cost the same. */

// THE FOUR STOCK FIGURES — the same ones the product's row on the list shows: what is ready, what is on its way, what it
// cost (the cross price under it), and how old the oldest units are. Said TWICE on the page, from the same read
// (the-warehouse-picker-splits-the-page): in Info as the product's TOTAL across every warehouse, and under the warehouse
// picker as that warehouse's. Unknown is a dash with the reason, never a 0 (#74).
interface StockFigure {
  key: "ready" | "ongoing" | "inTransit" | "cost" | "age";
  label: string;
  value: ReactNode;
  line: string;
}

function useStockFigures(stock: OwnerStockRow | undefined, markupBps: number, warehouseName?: string): StockFigure[] {
  const { t } = useTranslation();
  const pending = t("products.stat.pending");
  const days = stock && stock.oldestBatchUnix > 0n ? daysAgo(stock.oldestBatchUnix) : undefined;
  const stale = days !== undefined && days >= STALE_STOCK_DAYS;
  // DALAM TRANSFER, after Dikirim (in-transit-is-its-own-figure-beside-siap-and-dikirim) — always, 0 pcs included
  // (the-in-transit-column-shows-while-any-is-in-transit). Under a warehouse, the units on their way TO it.
  const inTransitKnown = stock?.inTransitQty !== undefined;
  const inTransit: StockFigure = {
    key: "inTransit",
    label: t("products.stat.inTransit"),
    value: inTransitKnown ? t("products.stat.pcs", { n: stock!.inTransitQty!.toString() }) : "—",
    // Under a warehouse, the units on their way TO it — the line says so.
    line: inTransitKnown
      ? `${formatRupiah(stock!.inTransitValue ?? 0)} · ${
          warehouseName
            ? t("products.stat.inTransitToHint", { warehouse: warehouseName })
            : t("products.stat.inTransitHint")
        }`
      : pending,
  };

  return [
    {
      key: "ready",
      label: t("products.stat.ready"),
      value: stock ? t("products.stat.pcs", { n: stock.readyQty.toString() }) : "—",
      line: stock ? `${formatRupiah(stock.readyValue)} · ${t("products.stat.readyHint")}` : pending,
    },
    {
      key: "ongoing",
      label: t("products.stat.ongoing"),
      value: stock ? t("products.stat.pcs", { n: stock.ongoingQty.toString() }) : "—",
      line: stock ? `${formatRupiah(stock.ongoingValueEst)} · ${t("products.stat.ongoingHint")}` : pending,
    },
    inTransit,
    {
      key: "cost",
      label: t("products.table.priceRange"),
      value: stock?.costKnown ? formatRupiahRange(stock.costMin, stock.costMax) : "—",
      line: stock?.costKnown
        ? `${t("products.table.cross")} ${formatRupiahRange(withMarkup(stock.costMin, markupBps), withMarkup(stock.costMax, markupBps))}`
        : pending,
    },
    {
      key: "age",
      label: t("products.table.stockAge"),
      value:
        days === undefined ? (
          "—"
        ) : (
          <Text as="span" color={stale ? "warning.fg" : undefined} data-stale={stale || undefined}>
            {t("products.table.days", { count: days })}
          </Text>
        ),
      line:
        days === undefined
          ? stock
            ? t("products.detail.nothingOnAShelf")
            : pending
          : t("products.table.stockAgeTitle", { date: formatUnixDate(stock!.oldestBatchUnix) }),
    },
  ];
}

/**
 * THE OVERVIEW — the chosen warehouse's figures as SMALL DETAILS, the list Info draws (owner: *"di overview tidak
 * perlu ada aman, dan pcs siap yang besar, cuma detail kecil aja di sana"*, `the-overview-is-small-details`): Siap,
 * Dikirim, Dalam transfer (in-transit-is-its-own-figure-beside-siap-and-dikirim), Rentang HPP, Umur stok. The one large figure and its chip are Info's alone — the page has one thing that stands
 * out, not two. Inside the warehouse card's first tab, so no box of its own (never a card inside a card).
 */
function OverviewFigures({ stock, markupBps, warehouseName }: { stock?: OwnerStockRow; markupBps: number; warehouseName?: string }) {
  const figures = useStockFigures(stock, markupBps, warehouseName);

  return (
    <Box data-testid="pd-overview">
      <FigureRows rows={figures} prefix="pd-overview-row" />
    </Box>
  );
}

/**
 * In Info: the product's totals, as plain figures — a card inside the Info card would be a card in a card. ONE PER LINE,
 * DOWN (owner: *"data stat ready, ongoing jangan jadi 4, 1 1 ke bawah"*): the label, then the figure and what it is
 * worth beside it, so the four read as a list down the record rather than a strip across it.
 */
function TotalFigures({
  stock,
  markupBps,
  category,
  lastOrderUnix,
}: {
  stock?: OwnerStockRow;
  markupBps: number;
  /** The category's path — the list's first row, read like the figures under it (owner: *"kategori samakan seperti siap, dikirim"*). */
  category: ReactNode;
  /** When it last sold — undefined while the read is in flight, 0 for never. */
  lastOrderUnix?: bigint;
}) {
  const { t } = useTranslation();
  const figures = useStockFigures(stock, markupBps);
  const rows: FigureRow[] = [
    { key: "category", label: t("products.field.category"), value: category, testId: "product-detail-category" },
    // Siap and Dikirim are the HIGHLIGHT above this list (the-stock-headline-stands-out), so the list carries the rest —
    // and the in-transit figure rides in the highlight beside Dikirim, so it is not listed here either.
    ...figures.filter((f) => f.key !== "ready" && f.key !== "ongoing" && f.key !== "inTransit"),
    // WHEN IT LAST MOVED, at the foot of the same list (owner: *"aktivitas masukkan ke info produk"*) — is it still
    // selling, and has stock come in behind the sales. Across every warehouse, as the rest of Info.
    {
      key: "lastOrder",
      label: t("products.stat.lastOrder"),
      value: <WhenOrNever unix={lastOrderUnix} />,
      testId: "product-detail-last-order",
    },
    {
      key: "lastRestock",
      label: t("products.stat.lastRestock"),
      value: <WhenOrNever unix={stock?.lastRestockUnix} />,
      testId: "product-detail-last-restock",
    },
  ];

  return <FigureRows rows={rows} prefix="pd-total" />;
}

function parseProductId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// ProductDetailPage is the read-only detail route for a product (#83) — a PAGE, not a dialog, reached by clicking a
// product row. It is the SELLING team's view: the team that owns the catalogue entry, as opposed to the warehouse that
// happens to hold the goods (which reads /inventories/products/:id instead).
//
// THE ORDER DETAIL'S SHAPE (owner: *"untuk detail kurang lebih aku ingin mirip dengan order detail"*,
// `the-product-page-is-one-page-of-sections`): back and the actions at the top, only the NAME sticking, a navigation
// on the left beside ONE PAGE OF SECTIONS — never tabs — in TWO ZONES split by the warehouse picker
// (`the-warehouse-picker-splits-the-page`):
//
//   every warehouse     INFO (the name, pictures, record, the four TOTAL figures), BATCH, PEMASOK ⚠ — and beside them
//                       PENJUALAN TIM LAIN (markup, lock), AKTIVITAS, PRODUK TURUNAN
//   ── the picker ──    the chosen warehouse's four figures
//   that warehouse      HARGA MODAL (the cost layers), RIWAYAT HARIAN ⚠, RIWAYAT STOK
export function ProductDetailPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  // Every link of the page keeps the root team's pick (`?team=`) — its back arrow, Ubah, the archive after a delete, Buat
  // Pesanan (the root team's order form reads the same pick) — and is exactly as written in any other team.
  const to = useScopedPath();
  // This page, handed to the form it opens — so the form's Back and Save return here (the-form-returns-where-it-was-opened).
  const location = useLocation();
  const { current } = useTeam();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const id = parseProductId(productId);
  const teamId = current?.teamId;

  // The WAREHOUSE LENS, over the overview and the Harga Modal and Riwayat Stok sections. 0n = everywhere.
  //
  // ONE piece of state behind ONE control: stock is held per warehouse, so "which building am I asking about" is one
  // question the whole money-and-movement half of this page is answering. Info is deliberately outside it: a SKU, a
  // category and a picture are not facts about a building.
  const [warehouseId, setWarehouseId] = useState<bigint>(0n);
  const warehouses = useTeams({ teamType: TeamType.WAREHOUSE, page: 1, pageSize: 100, reference: true });
  const warehouseName = warehouses.data?.teams.find((w) => w.id === warehouseId)?.name;

  // The Batch and Stock history rows each NAME a warehouse, and they span several once the lens is
  // open — so both need the same id→name lookup the note above uses. Resolved from the picker's own
  // feed rather than by a second read: the list is already loaded to populate the dropdown.
  const warehouseLabel = (id: bigint) =>
    warehouses.data?.teams.find((w) => w.id === id)?.name ?? `#${id}`;

  const query = useProductDetail({ teamId, productId: id });
  // Its own entry, so an inventory or selling hiccup costs the stock figures and not the product's
  // name — see the hook.
  const activityQuery = useProductActivity({ teamId, productId: id, warehouseId });
  // The product across every warehouse — Info's figures, the lock's badge, Aktivitas. The same entry as the lens's
  // while the lens is "every warehouse", so it is one read until a warehouse is chosen.
  const totalsQuery = useProductActivity({ teamId, productId: id, warehouseId: 0n });
  // PRODUK TURUNAN — the return maps both ways, named (produk-turunan-is-the-return-map). Asked from the id in the
  // address, beside the product's own read, so the section never waits for the record to land before it starts.
  const derived = useProductDerived({ teamId, productId: id });
  const archiveProduct = useArchiveProduct();
  const restoreProduct = useUnarchiveProduct();
  const deleteProduct = useDeleteProduct();
  const setLock = useSetProductLock();
  const setResearch = useSetProductResearch();

  const [archiving, setArchiving] = useState(false);
  // WHICH FORM IS BEING STARTED — the warehouse and quantity asked here first (the-order-and-restock-start-on-the-page).
  const [starting, setStarting] = useState<StartKind | null>(null);
  const [deleting, setDeleting] = useState(false);

  const product = query.data?.product ?? null;
  const categories = query.data?.categories ?? [];
  // THE TAG CARD'S api (the-team-code-and-product-tags-prototype-is-accepted) — the product's writers add and take off;
  // everyone else reads its chips, which ride on ProductDetail (`Product.tags`), never a read of their own.
  const tagsApi = useProductTags(product ? { id: product.id, teamId: product.teamId } : undefined);
  // THE PRODUCT'S OWN TEAM'S MARKS — whether it is a research team, which is what shows the *Produk riset* switch
  // (a-research-team-marks-its-research-products). Read by the PRODUCT's team id, never the current team context: Root
  // and the Administrator stand in another team here.
  const owningTeam = useTeamsByIds({ ids: product ? [product.teamId] : [] });
  const loading = query.isPending && id !== 0n;

  // A malformed id never reaches the server, so its message comes from here.
  const error = id === 0n ? "Invalid product id." : query.isError ? rpcError(query.error) : "";
  // THE TAB NAMES THE PRODUCT (the-browser-tab-names-the-page-and-its-record) — its name, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found.
  usePageTitle({ record: product && !error ? product.name : undefined });

  // ARCHIVE. Nothing is deleted — the row keeps its id, its stock outlives it, and its past orders
  // still name it — which is why every word the user reads says Archive.
  async function archive(target: Product) {
    if (teamId === undefined) {
      return;
    }

    try {
      await archiveProduct.mutateAsync({ teamId, productId: target.id });
      toaster.create({ type: "success", title: t("products.toast.archived", { productCode: target.productCode }) });
    } catch (err) {
      toaster.create({
        type: "error",
        title: t("products.toast.archiveFailed"),
        description: rpcError(err),
      });
    }
  }

  // DELETE, for good — offered once the product is archived. Only a product with no history is deleted; the server
  // refuses any other, and its reason (archive it instead) is the toast. Gone, so the page goes back to the archive.
  async function remove(target: Product) {
    if (teamId === undefined) {
      return;
    }

    try {
      await deleteProduct.mutateAsync({ teamId, productId: target.id });
      toaster.create({ type: "success", title: t("products.toast.deleted", { productCode: target.productCode }) });
      navigate(to("/products/archived"));
    } catch (err) {
      toaster.create({ type: "error", title: t("products.toast.deleteFailed"), description: rpcError(err) });
    }
  }

  // UNARCHIVE — under the code it kept: an archived product holds its code, so nothing can collide on the way back
  // (the-field-is-product-code-composed-on-write).
  async function restore(target: Product) {
    if (teamId === undefined) {
      return;
    }

    try {
      await restoreProduct.mutateAsync({ teamId, productId: target.id });
      toaster.create({
        type: "success",
        title: t("products.toast.restored", { productCode: target.productCode }),
      });
    } catch (err) {
      toaster.create({
        type: "error",
        title: t("products.toast.restoreFailed"),
        description: rpcError(err),
      });
    }
  }

  // Locking is edited in place, so it has no dialog and no save button — the switch falls back to the
  // server's answer on the refetch, and a failure is only noticeable as a toast.
  // THE LOCK, from its popover (`one-lock-three-ways`). Resolves whether it took, so the popover stays open on a
  // failure; the page follows the server's answer on the refetch.
  async function saveLock(target: Product, fields: { crossLocked: boolean; reservedStock?: number }): Promise<boolean> {
    if (teamId === undefined) {
      return false;
    }

    try {
      await setLock.mutateAsync({ teamId, productId: target.id, ...fields });
      toaster.create({ type: "success", title: t("products.lock.saved") });
      return true;
    } catch (err) {
      toaster.create({
        type: "error",
        title: t("products.toast.lockFailed"),
        description: rpcError(err),
      });
      return false;
    }
  }

  // THE RISET SWITCH, edited in place as the lock is — a ProductUpdate carrying `research` alone. Resolves whether it
  // took; the switch falls back to the stored mark when it did not, and the toast says why (the server's words).
  async function saveResearch(target: Product, research: boolean): Promise<boolean> {
    if (teamId === undefined) {
      return false;
    }

    try {
      await setResearch.mutateAsync({ teamId, productId: target.id, research });
      toaster.create({ type: "success", title: t(research ? "products.research.savedOn" : "products.research.savedOff") });
      return true;
    } catch (err) {
      toaster.create({ type: "error", title: t("products.research.failed"), description: rpcError(err) });
      return false;
    }
  }

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────
  // THE SIDE CARDS BESIDE THE MAIN COLUMN ONLY WHERE THE PAGE AREA HOLDS BOTH (owner: *"A"*,
  // the-product-pages-side-cards-stack-when-narrow) — measured on the area beside the nav, never the viewport's `xl`,
  // which ignores the sidebar: at 1440 with the sidebar open the main column got 531px for a Batch table of ≈650. Below
  // the floor the page draws its stacked layout, the side cards under Batch in their order; a phone is always stacked.
  // MEASURED BEFORE THE FIRST PAINT (a callback ref, useSideBySide), so a wide screen never paints the one-column layout
  // first and then jumps (owner, on the product page: *"ukuran gambarnya tidak konsisten, besar di awal dan jadi sesuai …
  // tiba-tiba"* — the reason the old breakpoint read the screen on the first render).
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(BATCH_SECTION_FLOOR_PX);

  // ONLY THE NAME STICKS (owner: *"nama produk sticky, header kembali ke produk dan action tidak perlu sticky"*) — and only
  // once the name in Info has scrolled away, so the page never shows it twice. The bar is drawn OVER the page rather
  // than in its flow, so appearing moves nothing; on a phone it sits under the section chips, which always stick.
  const stick = useStickyTitle(product !== null, isMobile);
  // WHICH WAREHOUSE TAB IS OPEN — Overview first. Only that tab is mounted, so only its rows are read
  // (the-warehouse-zone-is-tabs): the cost layers and the movements wait until somebody opens them.
  const [warehouseTab, setWarehouseTab] = useState<WarehouseTab>("overview");
  // THE RIWAYAT PRODUK CARD (#150) is drawn for the owning team's roles, Root and the Administrator — ProductLogList's
  // (readsProductHistory); its nav entry comes and goes with it, so the scroll spy reads one of two stable lists.
  const showsHistory = readsProductHistory(current?.role);
  const sectionKeys = sectionKeysFor(showsHistory);
  const { active, scrollTo } = useScrollSpy(
    product !== null,
    stick.bar,
    sectionKeys,
    productSectionDomId,
    wide ? PRODUCT_MAIN_SECTIONS : undefined,
  );
  const navSections = PRODUCT_SECTIONS.filter((s) => sectionKeys.includes(s.key)).map((s) => ({
    key: s.key,
    label: t(s.navKey),
    icon: s.icon,
  }));

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("products.heading")}</Heading>
        <Text color="fg.muted" data-testid="product-detail-no-team">
          {t("products.detail.noTeam")}
        </Text>
      </Stack>
    );
  }

  // The page's shape while the product loads, not a spinner on an empty page (motion-is-small-quick-and-shared).
  if (loading) {
    return <ListSkeleton heading rows={3} testId="product-detail-loading" />;
  }

  if (error || !product) {
    return (
      <Stack gap="section">
        <Button
          size="xs"
          variant="ghost"
          alignSelf="flex-start"
          data-testid="product-detail-back"
          onClick={() => navigate(to("/products"))}
        >
          <Icon as={ArrowLeft} boxSize="4" />
          {t("products.backToProducts")}
        </Button>
        <Text color="error.fg" data-testid="product-detail-error">
          {error || t("products.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  const categoryLabel =
    product.categoryId > 0n
      ? pathToRoot(categories, product.categoryId)
          .map((c) => c.name)
          .join(" › ")
      : "";

  // An archived product is reachable by URL, so the page has to say so — and offer the way back.
  // Editing is not the way back: ProductUpdate only touches live rows, so Edit is withdrawn here and
  // Restore takes its place.
  const archived = product.archived;
  const totalStock = totalsQuery.data?.stock;
  const lensStock = activityQuery.data?.stock;
  // The product's total in transit, beside Dikirim in the highlight — always, as useStockFigures' row.
  const totalInTransit = totalStock?.inTransitQty;
  const openEdit = () => navigate(to(`/products/${product.id}/edit`), { state: fromHere(location) });

  /** A section card, keyed by its entry in `sections.ts` — its id, icon and title come from there. */
  const section = (key: ProductSectionKey, children: ReactNode, marks?: ReactNode) => {
    const entry = productSection(key);

    return (
      <Section
        id={productSectionDomId(key)}
        icon={entry.icon}
        title={t(entry.titleKey)}
        marks={marks}
        testId={`pd-section-${key}`}
      >
        {children}
      </Section>
    );
  };

  // ── PRODUK TURUNAN — the return maps, both ways and across teams: what this product was mapped from, and every team's
  // own product mapped from it (produk-turunan-is-the-return-map). A refusal or a failure costs the section alone. ──────
  const derivedSection = section(
    "derived",
    <DerivedSection
      derived={derived.data}
      loading={derived.isPending}
      error={derived.isError ? rpcError(derived.error) : undefined}
    />,
  );

  // ── RIWAYAT PRODUK — the product's own changes, newest first (the-team-code-and-product-tags-prototype-is-accepted,
  // *the history*), read in the OWNING team's scope: Root standing in another team reads it too. ──────────────────────
  const historySection = showsHistory ? <ProductLogSection teamId={product.teamId} productId={product.id} /> : null;

  // ── INFO — the product across every warehouse: its name, the pictures, the record, and the four TOTAL figures. Not
  // read through the warehouse picker, which sits below the product-wide sections (the-warehouse-picker-splits-the-page).
  // The gallery a quarter of the row, so the picture identifies the product without becoming a poster. ─────────────────
  const infoSection = section(
    "info",
    <Grid templateColumns={{ base: "1fr", md: "minmax(0, 1fr) minmax(0, 3fr)" }} gap="section" alignItems="start">
      <ProductGallery images={product.images} name={product.name} prefix="product-detail" />

      <Stack gap="section" minW="0">
        {/* THE ONE THING THAT STANDS OUT — how much is ready, and whether the stock is healthy
            (the-stock-headline-stands-out). */}
        <StockHighlight
          ready={totalStock?.readyQty}
          line={
            totalStock
              ? [
                  t("products.detail.highlight.ongoing", { n: totalStock.ongoingQty.toString() }),
                  ...(totalInTransit !== undefined
                    ? [t("products.detail.highlight.inTransit", { n: totalInTransit.toString() })]
                    : []),
                  t("products.detail.highlight.value", { value: formatRupiah(totalStock.readyValue) }),
                ].join(" · ")
              : t("products.stat.pending")
          }
        />

        {/* THE RECORD AS ONE LIST, DOWN — the category first, read like the figures under it, then Siap, Dikirim, Rentang
            HPP and Umur stok as the product's TOTALS (owner: *"kategori samakan seperti siap, dikirim gitu"*). */}
        <TotalFigures
          stock={totalStock}
          markupBps={product.crossMarkupBps}
          category={categoryLabel}
          lastOrderUnix={totalsQuery.data?.activity?.lastOrderUnix}
        />

        <Fact label={t("products.field.description")} full>
          {product.description}
        </Fact>
      </Stack>
    </Grid>,
  );

  // ── THE HEADER ROW — back, the product's name with its SKU under it, and the actions held to the right (owner:
  // *"kembali dan actionnya juga, jadi default icon di sebelah judul, yang actionnya di nempel di kanan, di stickynya juga
  // ada"*). ONE builder, drawn twice: as the page's title right above the Info card, and as the sticky bar once that title
  // has scrolled behind it — so the bar is the same row in small, and nothing can be done from one that the other lacks.
  // The sticky copy's test ids carry `-sticky`, so the page's own stay unique. The row itself is shared with the
  // discover detail (ProductTitleRow, the-discover-detail-is-the-product-page). ──────────────────────────────────────
  const headerRow = (stuck: boolean) => {
    const id = (base: string) => (stuck ? base.replace("product-detail-", "product-detail-sticky-") : base);

    return (
      <ProductTitleRow
        stuck={stuck}
        prefix="product-detail"
        backLabel={t("products.backToProducts")}
        // An archived product goes back to the archive it was opened from (the-archive-is-a-page-of-its-own).
        onBack={() => navigate(to(archived ? "/products/archived" : "/products"))}
        name={product.name}
        titleRef={stick.title}
        sku={product.productCode}
        badges={
          archived && (
            <Badge colorPalette="gray" flexShrink={0} data-testid={id("product-detail-archived")}>
              {t("products.tab.archived")}
            </Badge>
          )
        }
        actions={headerActions(id)}
      />
    );
  };

  // THE ACTIONS, held to the right. On a phone they fold into ⋯ (a-phone-header-action-is-an-icon).
  // ORDER AND RESTOCK FROM HERE (owner: *"bagaimana cara untuk membuat order dan restok langsung di detail ini"*, then
  // *"oke"*, a-product-page-opens-the-order-and-restock-forms) — the warehouse and the quantity asked first, here
  // (the-order-and-restock-start-on-the-page), then the existing form with this product on its first line; its Back and
  // Save come back here.
  // NOTHING READY ANYWHERE, NOTHING TO ORDER (owner, asked: *"jika stok ready 0?"* — the button held back,
  // an-empty-product-cannot-start-an-order): the take draws at creation, so the form would only refuse it. Restok stays.
  const noStock = totalStock !== undefined && totalStock.readyQty === 0n;
  const openOrder = () => setStarting("order");
  const openRestock = () => setStarting("restock");
  // From the root team's pick, Buat Pesanan and Restok open the root team's order and restock forms ON the picked team —
  // each form keeps its selling team in the same `?team=` (root-manages-every-teams-orders-from-the-root-team,
  // a-root-restock-picks-the-selling-team); inside a team `to` leaves the link as it was.
  const continueTo = (kind: StartKind, warehouse: bigint, quantity: number) =>
    navigate(to(kind === "order" ? orderFormFor(product!.id, warehouse, quantity) : restockFormFor(product!.id, warehouse, quantity)), {
      state: fromHere(location),
    });

  function headerActions(id: (base: string) => string) {
    // None while the admin team monitors the team (the-admin-team-monitors-read-only).
    if (!canWrite(current)) {
      return null;
    }

    if (isMobile) {
      return (
        <CompactActions
          menuLabel={t("products.table.actions")}
          actions={
            archived
              ? [
                  { id: "restore", label: t("products.restore"), icon: RotateCcw, testId: id("product-detail-restore"), onClick: () => restore(product!) },
                  { id: "delete", label: t("products.delete"), icon: Trash2, danger: true, testId: id("product-detail-delete"), onClick: () => setDeleting(true) },
                ]
              : [
                  { id: "order", label: t("products.newOrder"), icon: ShoppingCart, testId: id("product-detail-order"), disabled: noStock, onClick: noStock ? undefined : openOrder },
                  { id: "restock", label: t("products.newRestock"), icon: PackagePlus, testId: id("product-detail-restock"), onClick: openRestock },
                  { id: "edit", label: t("products.edit"), icon: Pencil, testId: id("product-detail-edit"), onClick: openEdit },
                  { id: "archive", label: t("products.archive"), icon: Archive, danger: true, testId: id("product-detail-archive"), onClick: () => setArchiving(true) },
                ]
          }
        />
      );
    }

    if (archived) {
      // UNARCHIVE. No confirmation: putting a product back is the reversible direction, and an archived product keeps its
      // code, so nothing can collide on the way back (the-field-is-product-code-composed-on-write).
      return (
        <HStack gap="2" flexShrink={0}>
          <Button size="xs" variant="outline" loading={restoreProduct.isPending} data-testid={id("product-detail-restore")} onClick={() => restore(product!)}>
            <Icon as={RotateCcw} boxSize="4" />
            {t("products.restore")}
          </Button>
          {/* DELETE confirms: it cannot be undone, and only a product with no history is deleted. */}
          <Button size="xs" variant="outline" colorPalette="error" data-testid={id("product-detail-delete")} onClick={() => setDeleting(true)}>
            <Icon as={Trash2} boxSize="4" />
            {t("products.delete")}
          </Button>
        </HStack>
      );
    }

    return (
      <HStack gap="2" flexShrink={0}>
        <Box title={noStock ? t("products.start.noStock") : undefined}>
          <Button size="xs" variant="outline" disabled={noStock} data-testid={id("product-detail-order")} onClick={openOrder}>
            <Icon as={ShoppingCart} boxSize="4" />
            {t("products.newOrder")}
          </Button>
        </Box>
        <Button size="xs" variant="outline" data-testid={id("product-detail-restock")} onClick={openRestock}>
          <Icon as={PackagePlus} boxSize="4" />
          {t("products.newRestock")}
        </Button>
        <Button size="xs" variant="outline" data-testid={id("product-detail-edit")} onClick={openEdit}>
          <Icon as={Pencil} boxSize="4" />
          {t("products.edit")}
        </Button>
        {/* ARCHIVE confirms: it takes the product out of the pickers, new orders and restocks. */}
        <Button size="xs" variant="outline" colorPalette="error" data-testid={id("product-detail-archive")} onClick={() => setArchiving(true)}>
          <Icon as={Archive} boxSize="4" />
          {t("products.archive")}
        </Button>
      </HStack>
    );
  }
  const title = headerRow(false);

  // ── WHERE IT CAME FROM — the deliveries across every warehouse (each row names its own), so above the picker. ─────
  const batchSection = section(
    "batch",
    <BatchSection teamId={teamId} productId={product.id} warehouseLabel={warehouseLabel} />,
  );

  // ── TAG — the product's own tags (products-have-their-own-tag-list): `need_reprint_code` first and locked for everyone,
  // admins included; a custom tag with its ×; *Tambah tag…* for the product's writers; Kelola tag produk for the admins.
  // The first side card, beside Info (stacked: after Batch). ───────────────────────────────────────────────────────────
  const tagsSection = section("tags", <ProductTagsBox productId={product.id} tags={tagsOfProduct(product)} api={tagsApi} />);

  // ── WHO ELSE MAY SELL IT — the markup and the lock. A minimum in force is badged on the TOTAL stock
  // (one-lock-three-ways); an archived product only reads it. Then, only while the product's team is a research team, its
  // *Produk riset* switch (a-research-team-marks-its-research-products) — ProductUpdate's roles change it, anyone else
  // who sees the page reads it, and an archived product only reads it, as the lock. ─────────────────────────────────────
  const researchTeam = owningTeam.data?.[product.teamId.toString()]?.research === true;
  const crossSection = section(
    "cross",
    <Stack gap="card">
      <Fact label={t("products.field.crossMarkup")}>
        <Badge colorPalette={product.crossMarkupBps > 0 ? "brand" : "gray"} data-testid="product-detail-markup">
          {formatMarkup(product.crossMarkupBps)}
        </Badge>
      </Fact>
      <Fact label={t("products.lock.title")}>
        <Box data-testid="product-detail-lock">
          <ProductLockControl
            product={product}
            // The total read named this product: no row for it is 0 — never stocked — and still reading is unknown (#267).
            totalReady={totalReadyOfAnswer(totalsQuery.data !== undefined, totalStock)}
            editable={!archived && canWrite(current)}
            onSave={(fields) => saveLock(product, fields)}
            testId="product-detail-lock-control"
          />
        </Box>
      </Fact>
      {researchTeam && (
        <Box data-testid="product-detail-research">
          <Fact label={t("products.research.label")}>
            <ResearchSwitch
              checked={product.research}
              editable={!archived && canWrite(current) && writesProducts(current?.role)}
              onSave={(research) => saveResearch(product, research)}
              testId="product-detail-research-switch"
            />
          </Fact>
        </Box>
      )}
    </Stack>,
  );

  // ── THE WAREHOUSE ZONE — ONE card: the warehouse picker in its header, and under it TABS for what that warehouse
  // holds, OVERVIEW FIRST (owner: *"yang pergudang jadikan per tab biar ga load semuanya, yang statistik itu ganti design
  // jadi overview dan tab pertama"*, `the-warehouse-zone-is-tabs`; Pemasok then its own tab, *"pemasok beda tab sama
  // overview"*, `the-suppliers-are-a-tab-of-their-own`). Only the open tab is
  // mounted, so only its rows are read. Everything above this card is the product across every warehouse
  // (the-warehouse-picker-splits-the-page). On a phone the picker drops under the title, the full width. ───────────────
  const picker = <WarehouseFilter value={warehouseId} onChange={setWarehouseId} testId="pd-warehouse-filter" />;
  const warehouseEntry = productSection("warehouse");
  const warehouseSection = (
    <Section
      id={productSectionDomId("warehouse")}
      icon={warehouseEntry.icon}
      title={t(warehouseEntry.titleKey)}
      action={isMobile ? undefined : picker}
      testId="pd-section-warehouse"
    >
      {isMobile && picker}
      <WarehouseNote warehouseId={warehouseId} warehouseName={warehouseName} />

      <Tabs.Root
        value={warehouseTab}
        onValueChange={(e) => setWarehouseTab(e.value as WarehouseTab)}
        lazyMount
        unmountOnExit
        data-testid="pd-warehouse-tabs"
      >
        <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden">
          {WAREHOUSE_TABS.map((key) => (
            <Tabs.Trigger key={key} value={key} flexShrink={0} whiteSpace="nowrap" data-testid={`pd-tab-${key}`}>
              {t(`products.detail.tab.${key}`)}
            </Tabs.Trigger>
          ))}
          <Tabs.Indicator />
        </Tabs.List>

        {/* OVERVIEW — the warehouse's five figures, alone. */}
        <Tabs.Content value="overview" data-testid="pd-panel-overview">
          <OverviewFigures stock={lensStock} markupBps={product.crossMarkupBps} warehouseName={warehouseName} />
        </Tabs.Content>

        {/* PEMASOK — who supplies it, a tab of its own (owner: *"pemasok beda tab sama overview"*); the tab names it, so
            the panel carries no heading. With the store it was bought at, and the owner's last cost
            (the-supplier-tab-names-the-store) — real (ProductSupplierGoods), in the picker's warehouse
            (the-warehouse-picker-splits-the-page). */}
        <Tabs.Content value="suppliers" data-testid="pd-panel-suppliers">
          <SuppliersSection teamId={teamId} productId={product.id} warehouseId={warehouseId} showCost />
        </Tabs.Content>

        <Tabs.Content value="price" data-testid="pd-panel-price">
          <PriceSection teamId={teamId} product={product} warehouseId={warehouseId} />
        </Tabs.Content>

        {/* KELUAR MASUK HARIAN — the last fourteen days, real (ProductDailyMoves), in the picker's warehouse
            (the-warehouse-picker-splits-the-page). */}
        <Tabs.Content value="daily" data-testid="pd-panel-daily">
          <DailySection teamId={teamId} productId={product.id} warehouseId={warehouseId} />
        </Tabs.Content>

        <Tabs.Content value="history" data-testid="pd-panel-history">
          <HistorySection teamId={teamId} productId={product.id} warehouseId={warehouseId} warehouseLabel={warehouseLabel} />
        </Tabs.Content>
      </Tabs.Root>
    </Section>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="product-detail-page"
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {/* THE STICKY STRIP — the section chips on a phone (always), and the header bar under them, drawn over the page once
          the title has gone behind it. On a desktop the strip itself has no height: the bar overlays, nothing moves. */}
      <ProductStickyStrip
        prefix="product-detail"
        stripRef={stick.strip}
        barRef={stick.bar}
        shown={stick.past}
        isMobile={isMobile}
        chips={<SectionNav compact sections={navSections} ariaLabel={t("products.detail.nav.label")} active={active} onSelect={scrollTo} />}
      >
        {/* THE SAME ROW, IN SMALL — back, the name with the SKU under it, the actions on the right (owner: *"di stickynya
            juga ada"*). */}
        {headerRow(true)}
      </ProductStickyStrip>

      {starting && (
        <StartFormDialog
          kind={starting}
          open
          onOpenChange={(open) => !open && setStarting(null)}
          teamId={teamId}
          product={product}
          initialWarehouseId={warehouseId}
          onContinue={(warehouse, quantity) => continueTo(starting, warehouse, quantity)}
        />
      )}

      <ConfirmDialog
        open={archiving}
        onOpenChange={setArchiving}
        title={t("products.archiveDialog.title")}
        message={t("products.archiveDialog.message", { productCode: product.productCode })}
        confirmLabel={t("products.archiveDialog.confirmLabel")}
        onConfirm={() => archive(product)}
      />

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("products.deleteDialog.title")}
        message={t("products.deleteDialog.message", { productCode: product.productCode })}
        confirmLabel={t("products.deleteDialog.confirmLabel")}
        onConfirm={() => remove(product)}
      />

      {/* THE NAVIGATION, THEN THE SECTIONS — the order detail's shape. ⚠ \`minmax(0, 1fr)\` so a wide table scrolls in its
          own box instead of pushing the column, and \`alignItems="start"\` so the nav's cell can stick. */}
      <Grid templateColumns={isMobile ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"} gap="section" alignItems="start">
        {!isMobile && (
          <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
            <SectionNav sections={navSections} ariaLabel={t("products.detail.nav.label")} active={active} onSelect={scrollTo} />
          </Box>
        )}

        {/* TWO ZONES (the-warehouse-picker-splits-the-page). ABOVE, the product across every warehouse: the title, Info
            and Batch, with the short reference cards BESIDE Info on a wide screen (owner: *"info produk tidak penuh jadi
            penjualan tim lain ke bawah jadi disebelahnya"*). BELOW, the warehouse card and its tabs
            (the-warehouse-zone-is-tabs). A JS branch, so no card exists twice. */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {title}
          {wide ? (
            <Grid templateColumns={`minmax(0, 1fr) ${SIDE_COLUMN}`} gap="section" alignItems="start" minW="0">
              {/* The warehouse card is as wide as Info and Batch (owner: *"per gudang selebar batch dan info"*) — the
                  main column, the side cards beside it. */}
              <Stack gap="section" minW="0" data-testid="product-detail-main-column">
                {infoSection}
                {batchSection}
                {warehouseSection}
              </Stack>
              <Stack gap="section" minW="0" data-testid="product-detail-side-column">
                {tagsSection}
                {crossSection}
                {derivedSection}
                {historySection}
              </Stack>
            </Grid>
          ) : (
            <>
              {infoSection}
              {batchSection}
              {tagsSection}
              {crossSection}
              {derivedSection}
              {historySection}
              {warehouseSection}
            </>
          )}
        </Stack>
      </Grid>
    </Stack>
  );
}
