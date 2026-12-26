import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Box, Button, Grid, Heading, Icon, Stack, Text } from "@chakra-ui/react";
import { ArrowRightLeft, Gift, PackageSearch } from "lucide-react";

import { rpcError } from "../../api/clients";
import { type CompactAction, CompactActions } from "../../components/chrome/CompactActions";
import { Section } from "../../components/chrome/DetailSection";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { AdjustStockDialog } from "../../features/inventory/AdjustStockDialog";
import { ReportFoundDialog } from "../../features/inventory/ReportFoundDialog";
import { StockDetailPhone } from "../../features/inventory/StockDetailPhone";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { useRackDetail } from "../../features/racks/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { enterStep } from "../../lib/motion";
import { canAdjustStock, canReportFound } from "../../lib/roles";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { MoveGoodsDialog } from "./components/MoveGoodsDialog";
import { RackFacts } from "./components/RackFacts";
import { RackFigures } from "./components/RackFigures";
import { RackGoods } from "./components/RackGoods";
import { RackHistory } from "./components/RackHistory";
import { RackTitleRow } from "./components/RackTitleRow";
import { RecordSampleDialog } from "./components/RecordSampleDialog";
import { RACK_DETAIL_PENDING } from "./pending";
import { RACK_MAIN_SECTIONS, RACK_SECTION_KEYS, type RackSectionKey, rackSection, rackSectionDomId } from "./sections";
import { useRackLedger } from "./useRackLedger";
import { useRackShelf } from "./useRackShelf";

// Produk's card at its narrowest with none of its table's six columns cut.
const MAIN_FLOOR_PX = 720;

function parseRackId(raw: string | undefined): bigint {
  if (!raw) return 0n;

  try {
    const id = BigInt(raw);
    // Zero and negatives are as invalid as "abc": the proto demands uint64 > 0, so such an id can
    // only ever be refused. Fail it here rather than spend a round-trip proving it.
    return id > 0n ? id : 0n;
  } catch {
    return 0n;
  }
}

// RackDetailPage answers the questions someone standing at a shelf has (#138/#197): which rack is this, what is on it,
// what it is worth, and what has happened to it — a PAGE, not a dialog, because it is a record being read.
//
// WHAT IT IS WORTH IS EVERY READER'S, A WAREHOUSE'S TOO (placement.md given 11 — the 🔄 2026-11-20 line of
// a-warehouse-sees-ready-value-but-a-shelf-only-units ended the shelf's units-only reading, backlog #109). The page still
// draws the money only where the server sent it — the tile's value line, Harga/pcs and Nilai, the phone block's price
// line — so a read with no money would show no empty column and no Rp 0.
//
// ONE PAGE OF SECTIONS, AS EVERY OTHER DETAIL PAGE (owner: *"iya seperti usulmu, gunakan detail lain sebagai
// referensi"*, a-rack-page-is-one-page-of-sections) — the product page's and the restock pages' shape. It REPLACES the
// five vertical tabs of #197, and their pairs that read twice on one page are one section each: Produk carries Harga's
// two columns, Riwayat carries Riwayat Penempatan as its Penempatan chip.
//
//   ┌ Produk  ┐   ← A-01-1  Aisle A bawah                         [⊕ Temuan] [🎁 Sampel] [⇄ Pindah Rak]
//   │ Riwayat │   [Di rak ini 25 pcs · Rp …]  [Produk 3]  [Opname terakhir …]
//   └ Info    ┘   ┌ Produk ── Produk · Tim · Di rak ini · Harga satuan · Nilai · ⋯ ┐   ┌ Info ── Kode · Nama · Deskripsi ┐
//                 ┌ Riwayat ── (Semua) (Hanya penempatan) ─────────────────────────┐
//
// The nav on the left (Section, SectionNav, useScrollSpy); the title row sticks once it scrolls away. Info is the rack's
// short record, so where there is room it stands beside the rest, as a batch's. On a phone the three are tabs, the acts are
// at the foot, and each product is a card (StockDetailPhone).
//
// The page exists because a warehouse holds OTHER TEAMS' goods: a selling team raises a restock for its own product and
// accepting it (#137) puts that product on this warehouse's shelf — so whose each thing is has its own column.
export function RackDetailPage() {
  const { t } = useTranslation();
  const { rackId: rackIdParam } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const isMobile = useIsMobile();
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its search; by a
  // link, the list.
  const backTo = cameFrom(useLocation()) ?? "/inventories/racks";

  const rackId = parseRackId(rackIdParam);
  const teamId = current?.teamId;

  // Which rack is this, and the header's figures (useRackDetail). Kept apart from the shelves so that paging one does not
  // re-ask for the header, and a rack that fails to load fails the whole page — there is no useful "contents of a rack we
  // cannot name". A by-id read: another rack's answer is never drawn under this address.
  const detail = useRackDetail({ teamId, rackId });
  const rack = detail.data?.rack ?? null;
  const summary = detail.data?.summary ?? null;
  // THE TAB NAMES THE RACK (the-browser-tab-names-the-page-and-its-record) — the code painted on the shelf, as its title
  // reads it, once THIS rack has loaded; the section alone while it loads, fails or is not found (the branches below).
  usePageTitle({ record: current && rack && rack.id === rackId && !detail.error ? rack.code : undefined });

  // The writes off this rack (placement_decision.md): Move Goods, Record Sample (a-sample-is-recorded-on-rack-detail) and
  // Report Found. The reads are query hooks (features/racks/queries.ts), so a write refreshes them by INVALIDATION — a
  // move or a sample invalidates `racks` (useInvalidateStock), and the header, the shelf and the history ask again, once
  // each, IN PLACE: a refresh moves nothing (motion-is-small-quick-and-shared; HARD RULE 10). The page stays drawn while
  // it asks and the new answer lands where the old one was; only the shelf's and the history's rows dim under
  // RefreshOverlay. The skeletons are the FIRST load's alone — re-drawing them on a refresh swapped the whole page out and
  // made it rise in again (backlog #45). A found report posts nothing (useReportFound), so nothing here reads again.
  const [dialog, setDialog] = useState<"move" | "sample" | "found" | null>(null);
  // ADJUST STOCK, from a product row's ⋯ (broken-is-recorded-by-a-count-or-a-quick-adjust): which product, and what it
  // held on this rack when its row was picked. The dialog is mounted only while one is open — closed, it reads nothing.
  // Its post invalidates `racks` (useAdjustStock → useInvalidateStock), so the header, the shelf and the history read
  // again in place, as after a move.
  const [adjusting, setAdjusting] = useState<{ product: Product; onHand: bigint } | null>(null);

  // WHAT IS ON IT, PRICED — Produk's read and its pager (useRackShelf).
  const shelf = useRackShelf(teamId, rackId);

  // WHAT HAS HAPPENED TO IT — Riwayat's read and its chip and pager (useRackLedger), asked beside the rack and the shelf:
  // it needs only the address's rack (#134).
  const ledger = useRackLedger(teamId, rackId);

  // The names alone, for the dialogs, which show a team inside a product's line.
  const teamNames = useMemo(() => new Map([...shelf.teams].map(([id, team]) => [id, team.name])), [shelf.teams]);

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────────
  // Info beside the rest only where both fit — measured, since the app's sidebar takes its width first.
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(MAIN_FLOOR_PX);
  const stick = useStickyTitle(rack !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    rack !== null && !isMobile,
    stick.bar,
    RACK_SECTION_KEYS,
    rackSectionDomId,
    wide ? RACK_MAIN_SECTIONS : undefined,
  );
  const navSections = useMemo(
    () => RACK_SECTION_KEYS.map((key) => ({ key, label: t(rackSection(key).titleKey), icon: rackSection(key).icon })),
    [t],
  );

  // No current team means there is no warehouse to read a rack against — the whole page is meaningless.
  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("racks.detail.title")}</Heading>
        <Text color="fg.muted" data-testid="rack-detail-no-team">
          {t("racks.selectTeam")}
        </Text>
      </Stack>
    );
  }

  const back = () => navigate(backTo);

  // THIS rack is on screen — a refresh keeps it drawn; another rack's (the address changed) is not this page's to show:
  // the read is keyed by the rack, so its answer is this rack's or nothing yet.
  const shown = rack !== null && rack.id === rackId;
  // Another warehouse's rack is NotFound, and so is a deleted one — rpcError says which.
  const failure = rackId === 0n ? t("racks.detail.invalidId") : detail.error ? rpcError(detail.error) : "";

  // The FIRST load shows the page's shape (motion-is-small-quick-and-shared) — and only the first: a re-read of a rack
  // already drawn keeps it drawn (`isPending` is the first load alone), so the page never swaps itself for its skeleton
  // and rises in again (backlog #45).
  if (detail.isPending && !failure) {
    return <ListSkeleton heading rows={3} testId="rack-detail-loading" />;
  }

  if (failure || !rack || !shown) {
    return (
      <Stack gap="section">
        <RackTitleRow stuck={false} code={t("racks.detail.title")} name="" onBack={back} />
        <Text color="error.fg" data-testid="rack-detail-error">
          {failure || t("racks.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  // REPORT FOUND (staff-may-report-a-found): units found on this shelf, sent for the Owner's or Admin's approval. Its
  // place here was accepted 2026-11-03 (the-staff-found-screens-are-accepted).
  const reportsFound = canReportFound(current.role);
  // ADJUST STOCK ON EACH PRODUCT ROW (broken-is-recorded-by-a-count-or-a-quick-adjust, owner "A": the quick change is the
  // Adjust Stock dialog itself, and on rack detail each product row opens it with this rack already chosen) — for those
  // StockAdjust lets correct a shelf: the warehouse Owner and Admin, Root and the Administrator. Staff record a broken unit
  // at a count, and see no ⋯; nor does the admin team while it monitors (the-admin-team-monitors-read-only).
  const adjusts = canWrite(current) && canAdjustStock(current.role);

  // THE ACTS OFF THIS RACK — none while the admin team monitors the warehouse (the-admin-team-monitors-read-only). Buttons in
  // a desktop's title row, their icons in its sticky bar (test ids suffixed `-sticky`), and at the foot on a phone, Pindah
  // Rak the big one. All bordered: the page is read, and each is an occasional act, not the rack's next step.
  const acts = (suffix = ""): CompactAction[] =>
    !canWrite(current)
      ? []
      : [
          ...(reportsFound
            ? [
                {
                  id: "found",
                  label: t("racks.reportFound.action"),
                  icon: PackageSearch,
                  testId: `rack-action-report-found${suffix}`,
                  onClick: () => setDialog("found"),
                },
              ]
            : []),
          {
            id: "sample",
            label: t("racks.sample.action"),
            icon: Gift,
            testId: `rack-action-sample${suffix}`,
            onClick: () => setDialog("sample"),
          },
          {
            id: "move",
            label: t("racks.move.action"),
            icon: ArrowRightLeft,
            primary: true,
            testId: `rack-action-move${suffix}`,
            onClick: () => setDialog("move"),
          },
        ];
  const buttons = acts().map((act) => (
    <Button key={act.id} variant="outline" flexShrink={0} data-testid={act.testId} onClick={act.onClick}>
      <Icon as={act.icon} boxSize="4" />
      {act.label}
    </Button>
  ));

  // ── THE TITLE ROW — ONE builder, drawn twice: as the page's title, and as the sticky bar once that title has scrolled
  // behind it (the-title-row-is-the-sticky-bar). ──────────────────────────────────────────────────────────────────────
  const titleRow = (stuck: boolean) => (
    <RackTitleRow
      stuck={stuck}
      code={rack.code}
      name={rack.name}
      empty={summary?.totalOnHand === 0n}
      onBack={back}
      actions={
        isMobile ? undefined : stuck ? (
          <Box data-testid="rack-detail-sticky-actions">
            <CompactActions menuLabel={t("racks.detail.actions")} menuTestId="rack-actions-sticky" actions={acts("-sticky")} />
          </Box>
        ) : (
          buttons
        )
      }
    />
  );

  const head = (
    <Stack ref={stick.title} gap="2" minW="0">
      {titleRow(false)}
      <NotImplementedSummary list={RACK_DETAIL_PENDING} />
    </Stack>
  );

  const figures = <RackFigures summary={summary} products={shelf.loading || shelf.error ? undefined : shelf.totalItems} />;
  const goods = (
    <RackGoods shelf={shelf} onAdjust={adjusts ? (product, onHand) => setAdjusting({ product, onHand }) : undefined} />
  );
  const history = <RackHistory ledger={ledger} testId="rack-history" />;
  const facts = <RackFacts rack={rack} beside={wide} />;

  const strip = (
    <ProductStickyStrip prefix="rack-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
      {titleRow(true)}
    </ProductStickyStrip>
  );

  const dialogs = teamId !== undefined && (
    <>
      <MoveGoodsDialog
        warehouseId={teamId}
        rack={rack}
        teamNames={teamNames}
        open={dialog === "move"}
        onOpenChange={(open) => setDialog(open ? "move" : null)}
      />
      <RecordSampleDialog
        warehouseId={teamId}
        rack={rack}
        teamNames={teamNames}
        open={dialog === "sample"}
        onOpenChange={(open) => setDialog(open ? "sample" : null)}
      />
      {reportsFound && (
        <ReportFoundDialog
          warehouseId={teamId}
          rack={rack}
          open={dialog === "found"}
          onOpenChange={(open) => setDialog(open ? "found" : null)}
        />
      )}
      {/* This rack chosen and the only one offered, the row's product the one adjusted — as a batch's page opens it on its
          batch. *Tersedia* is the dialog's own read of where the product sits; this page reads only its shelf. */}
      {adjusts && adjusting && (
        <AdjustStockDialog
          key={adjusting.product.id.toString()}
          warehouseId={teamId}
          product={adjusting.product}
          fixedRack={{ id: rack.id, onHand: adjusting.onHand }}
          open
          onOpenChange={(open) => {
            if (!open) setAdjusting(null);
          }}
        />
      )}
    </>
  );

  if (isMobile) {
    return (
      <StockDetailPhone
        prefix="rack-detail"
        strip={strip}
        head={head}
        tabs={RACK_SECTION_KEYS.map((key) => ({ key, label: t(rackSection(key).shortKey), icon: rackSection(key).icon }))}
        tabsLabel={t("racks.detail.navLabel")}
        actions={acts()}
        actionsLabel={t("racks.detail.actions")}
        content={{
          products: (
            <Stack gap="section">
              {figures}
              <Box data-testid="rack-products-panel">{goods}</Box>
            </Stack>
          ),
          history: <Box data-testid="rack-history-panel">{history}</Box>,
          info: <Box data-testid="rack-info-panel">{facts}</Box>,
        }}
      >
        {dialogs}
      </StockDetailPhone>
    );
  }

  // THE PAGE ARRIVES IN ORDER, as a batch's (the-batch-page-arrives-in-order) — each block one step after the one above it.
  const arrives = (step: number, node: ReactNode) => (
    <Box minW="0" {...enterStep(step)}>
      {node}
    </Box>
  );
  // A section card, its id, icon and title from `sections.ts`; what it holds is the line under its title.
  const section = (key: RackSectionKey, children: ReactNode, description?: string) => (
    <Section
      id={rackSectionDomId(key)}
      icon={rackSection(key).icon}
      title={t(rackSection(key).titleKey)}
      description={description}
      testId={`rack-${key}-panel`}
    >
      {children}
    </Section>
  );
  // Beside Produk it arrives with it; under Riwayat, last.
  const info = arrives(wide ? 2 : 4, section("info", facts));

  return (
    <Box data-testid="rack-detail-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {strip}

      {/* ⚠ `minmax(0, 1fr)` so a wide table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)" {...enterStep(0)}>
          <SectionNav sections={navSections} ariaLabel={t("racks.detail.navLabel")} active={active} onSelect={scrollTo} />
        </Box>

        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {arrives(0, head)}
          {arrives(1, figures)}
          {/* ⚠ ONE TREE FOR BOTH WIDTHS: crossing the measure (a window dragged) re-mounts nothing that reads — only Info,
              which holds no state, moves between the columns (backlog #45). */}
          <Grid templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
            <Stack gap="section" minW="0">
              {arrives(2, section("products", goods, t("racks.detail.productsLine")))}
              {arrives(3, section("history", history, t("racks.detail.historyLine")))}
            </Stack>
            {info}
          </Grid>
        </Stack>
      </Grid>

      {dialogs}
    </Box>
  );
}
