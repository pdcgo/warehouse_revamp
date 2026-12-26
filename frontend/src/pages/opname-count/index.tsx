import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Badge, Box, Button, Flex, Icon, List, Span, Stack, Text } from "@chakra-ui/react";
import { ClipboardCheck, Grid3x3, PackageOpen, PackagePlus, Repeat, SearchX } from "lucide-react";

import { rpcError } from "../../api/clients";
import { type CompactAction, CompactActions } from "../../components/chrome/CompactActions";
import { FilterBar, SettledSearch } from "../../components/chrome/FilterBar";
import { FootActions } from "../../components/chrome/FootActions";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ProductListItem } from "../../components/products/ProductListItem";
import { lineLayout } from "../../features/inventory/countedLineLayout";
import { OpnamePlanBadge } from "../../features/opname/OpnameBadges";
import { OpnameProgress } from "../../features/opname/OpnameProgress";
import { OpnameTitleRow } from "../../features/opname/OpnameTitleRow";
import { useOpnameRackCount, useOpnameRacks, useOpnameSession } from "../../features/opname/queries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { useProductsByIds } from "../../features/products/queries";
import { useRackNames } from "../../features/racks/queries";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { type OpnameRow, OpnameSessionStatus } from "../../gen/warehouse/inventory/v1/opname_pb";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { FILLS_PHONE, useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { useElementWidth } from "../../lib/useElementWidth";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { AddFoundDialog } from "./components/AddFoundDialog";
import { CountRowCard } from "./components/CountRowCard";
import { CountRowWide } from "./components/CountRowWide";
import { RackTable } from "./components/RackTable";
import { RackTile, rackStateOf } from "./components/RackTile";

// OpnameCountPage — COUNTING, AT THE SHELF (opname.md §How Staff Work On Session): pick the rack you stand at first — a table
// on a desktop (RackTable), a tile each on a phone (RackTile) — then count its products where they stand, a card each in the
// three parts Accept Delivery gives a line of the box (CountRowWide), sections of one card on a phone (CountRowCard). The
// rack's own list comes from OpnameRackCount, which never carries a book figure before its row is counted — the blind count
// is the API's, not only the screen's (a-count-is-blind-then-revealed).
//
//   ← Hitung Opname #15                       ← Rak A-01-1  Opname #15         [Ganti Rak] [Tambah Produk]
//     [Semua rak] 3 / 6 baris ▓▓▓░░░ 50%          [Sedang dihitung] 1 / 3 produk ▓▓▓░░░░░░ 33%
//   Pilih Rak
//   [⌕ Cari kode rak…                    ]      ⚠ Hitung dengan teliti …
//   [the racks: a table]                        [one card per product]
//
// Its two acts are on the title row, at the foot on a phone: Tambah Produk while products are left, and Ganti Rak — the
// next step, so the filled one — once every product here is counted.
//
// An `all` count lists every rack, empty ones too (an-all-count-visits-every-rack): an empty rack shows nothing expected,
// and the counter adds what is really there.
//
// Built on OpnameService (inventory_v1/opname_*.go, accepted 2026-11-02 — the-count-prototype-is-accepted).
export function OpnameCountPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const { t } = useTranslation();
  const params = useParams();
  const sessionId = BigInt(params.sessionId ?? "0");
  const [search, setSearch] = useSearchParams();
  const rackParam = search.get("rack");
  const placementId = rackParam ? BigInt(rackParam) : 0n;

  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);

  const teamId = current?.teamId;
  const detail = useOpnameSession({ teamId, sessionId });
  // THE TAB NAMES THE COUNT (the-browser-tab-names-the-page-and-its-record) — this sub-page's own heading, its words
  // without the number (Opname / Count), from the first render; the count's number, as the heading reads it, once it is
  // drawn — nothing while it loads, fails or is not found (the branches below).
  const named = detail.data?.session;
  usePageTitle({
    heading: t("opnameSession.table.session"),
    record: current && named ? `#${named.id.toString()}` : undefined,
  });
  const racks = useOpnameRacks({ teamId, sessionId, q, page, pageSize: 20 });
  // The count's own answer names a rack by its code; what the warehouse calls it is the racks' own.
  const rackNames = useRackNames({ warehouseId: teamId ?? 0n }).data;
  const rack = useOpnameRackCount({ teamId, sessionId, placementId });
  const rows = rack.data?.rows ?? [];
  const teams = useTeamsByIds({ ids: rows.map((r) => r.teamId) });
  // The cover pictures, in one batch — someone at a shelf recognises the picture before the SKU.
  const products = useProductsByIds({ teamId, productIds: rows.map((r) => r.productId) }).data;
  // The cards' column, measured: a card arranges its three parts by the room IT has, as Accept Delivery's.
  const [cardsRef, cardsWidth] = useElementWidth<HTMLDivElement>();
  const layout = lineLayout(cardsWidth);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const stick = useStickyTitle(named !== undefined && named !== null, isMobile);

  if (!current || teamId === undefined) {
    return <Text color="fg.muted">{t("opnameSession.selectTeam")}</Text>;
  }
  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (detail.isPending) return <ListSkeleton heading rows={3} testId="opname-count-loading" />;

  // Out of the count goes where the page was opened (a-form-returns-where-it-was-opened); off a rack, back to the racks.
  const leave = () => navigate(cameFrom(location) ?? "/inventories/opname/sessions");
  const session = detail.data?.session ?? null;
  if (!session) {
    return (
      <Stack gap="section">
        <OpnameTitleRow prefix="opname-count" stuck={false} title={t("opnameSession.title")} onBack={leave} />
        <Text color="error.fg" data-testid="opname-count-session-error">
          {detail.isError ? rpcError(detail.error) : t("opnameSession.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  const active = session.status === OpnameSessionStatus.ACTIVE;
  // The state travels with the rack, so the way out is still known from inside one.
  const pickRack = (id: bigint) => setSearch(id > 0n ? { rack: id.toString() } : {}, { state: location.state });
  const teamName = (id: bigint) => teams.data?.[id.toString()]?.name ?? `#${id}`;
  // The name and the code are the snapshot's; only the picture is looked up — at the shelf it is recognised before the SKU.
  const productOf = (row: OpnameRow) => {
    const product = products?.get(row.productId.toString());
    const src = product?.defaultImageUrl || product?.defaultImageThumbnailUrl;

    return (
      <ProductListItem
        product={{
          id: row.productId,
          name: row.productName,
          productCode: row.productCode,
          defaultImageUrl: product?.defaultImageUrl,
          defaultImageThumbnailUrl: product?.defaultImageThumbnailUrl,
        }}
        teamName={teamName(row.teamId)}
        onImageClick={src ? () => setPreview({ src, title: row.productName, caption: row.productCode }) : undefined}
      />
    );
  };
  const onRack = active && placementId > 0n;
  const here = (onRack ? rack.data?.rack : undefined) ?? undefined;
  const title = t("opnameSession.count.title", { id: session.id.toString() });
  const rackDone = !!here && here.rowCount > 0n && here.countedRowCount === here.rowCount;

  // THE ACTS on a rack, the next step last on a desktop and the big one on a phone.
  const acts = (suffix = ""): CompactAction[] => {
    if (!here) return [];
    const change: CompactAction = {
      id: "change-rack",
      label: t("opnameSession.count.changeRack"),
      icon: Repeat,
      primary: rackDone,
      testId: `opname-count-change-rack${suffix}`,
      onClick: () => pickRack(0n),
    };
    const add: CompactAction = {
      id: "add-found",
      label: t("opnameSession.found.open"),
      icon: PackagePlus,
      primary: !rackDone,
      testId: `opname-count-add-found${suffix}`,
      onClick: () => setAdding(true),
    };

    return rackDone ? [add, change] : [change, add];
  };

  // How far it has got: this rack's products once one is picked, the whole count's rows before.
  const progress = here ? (
    here.rowCount > 0n && (
      <OpnameProgress
        percent
        inline={!isMobile}
        counted={here.countedRowCount}
        rows={here.rowCount}
        words={t("opnameSession.count.rackProgress", { counted: here.countedRowCount.toString(), rows: here.rowCount.toString() })}
        testId="opname-count-rack-progress"
      />
    )
  ) : (
    <OpnameProgress percent inline={!isMobile} counted={session.countedRowCount} rows={session.rowCount} testId="opname-count-session-progress" />
  );

  // Where the rack is with its count — or, before one is picked, which kind of count this is.
  const badge = here ? (
    <Badge colorPalette={rackStateOf(here).color} flexShrink={0}>
      {t(rackStateOf(here).key)}
    </Badge>
  ) : (
    <OpnamePlanBadge plan={session.plan} />
  );

  const titleRow = (stuck: boolean) => (
    <OpnameTitleRow
      prefix="opname-count"
      stuck={stuck}
      title={
        here ? (
          <>
            {t("opnameSession.count.rack")} <Span data-testid={stuck ? undefined : "opname-count-rack-code"}>{here.code}</Span>
          </>
        ) : (
          title
        )
      }
      // Which count, beside the rack's code; the badge stands under the title, and beside it on the bar's one line.
      badges={
        !here ? undefined : stuck ? (
          badge
        ) : (
          <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap" flexShrink={0} data-testid="opname-count-rack-session">
            {t("opnameSession.detail.title", { id: session.id.toString() })}
          </Text>
        )
      }
      under={
        !stuck && (
          <Flex align="center" gap="3" minW="0" mt="1" maxW={{ md: "28rem" }}>
            {badge}
            {active && !isMobile && (
              <Box flex="1" minW="0">
                {progress}
              </Box>
            )}
          </Flex>
        )
      }
      onBack={() => (placementId > 0n ? pickRack(0n) : leave())}
      actions={
        isMobile || !here ? undefined : stuck ? (
          <Box data-testid="opname-count-sticky-actions">
            <CompactActions menuLabel={t("opnameSession.count.actions")} menuTestId="opname-count-sticky-menu" actions={acts("-sticky")} />
          </Box>
        ) : (
          acts().map((act) => (
            <Button
              key={act.id}
              flexShrink={0}
              variant={act.primary && rackDone ? "solid" : "outline"}
              colorPalette={act.primary && rackDone ? "brand" : "gray"}
              data-testid={act.testId}
              onClick={act.onClick}
            >
              <Icon as={act.icon} boxSize="4" />
              {act.label}
            </Button>
          ))
        )
      }
    />
  );

  return (
    <Flex
      {...(isMobile ? { ...FILLS_PHONE, flex: "1", layerStyle: "phoneText" } : {})}
      direction="column"
      minW="0"
      data-testid="opname-count-page"
    >
      {/* On a long rack, where you are stays in reach. */}
      <ProductStickyStrip prefix="opname-count" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
        {titleRow(true)}
      </ProductStickyStrip>

      <Stack gap="section" flex="1" minW="0">
        <Stack ref={stick.title} gap="3" minW="0">
          {titleRow(false)}
          {/* A phone's header is its one row; how far it has got is the first line under it. */}
          {isMobile && active && progress}
        </Stack>

        {!active && <EmptyHint icon={ClipboardCheck} title={t("opnameSession.count.closed")} testId="opname-count-closed" />}

        {active && placementId === 0n && (
          <Stack gap="card" data-testid="opname-count-racks">
            <Stack gap="0.5">
              <Text textStyle="md" fontWeight="bold">
                {t("opnameSession.count.pickRack")}
              </Text>
              <Text fontSize="sm" color="fg.muted">
                {t("opnameSession.count.pickRackHelp")}
              </Text>
            </Stack>
            <FilterBar active={q !== ""} testId="opname-count-filters">
              <SettledSearch
                word={q}
                onSearch={(word) => {
                  setQ(word);
                  setPage(1);
                }}
                placeholder={t("opnameSession.count.rackSearch")}
                testId="opname-count-rack-search"
                fill
              />
            </FilterBar>
            {racks.isError ? (
              <Text color="error.fg">{rpcError(racks.error)}</Text>
            ) : racks.isPending ? (
              <ListSkeleton rows={3} testId="opname-count-racks-loading" />
            ) : racks.data.racks.length === 0 ? (
              <EmptyHint
                size="sm"
                icon={q !== "" ? SearchX : Grid3x3}
                title={t("opnameSession.count.noRack")}
                testId="opname-count-racks-empty"
              />
            ) : (
              <RefreshOverlay busy={racks.isFetching}>
                {isMobile ? (
                  <Stack gap="card">
                    {racks.data.racks.map((r) => (
                      <RackTile key={r.placementId.toString()} rack={r} name={rackNames?.[r.placementId.toString()]} onPick={() => pickRack(r.placementId)} />
                    ))}
                  </Stack>
                ) : (
                  <RackTable racks={racks.data.racks} names={rackNames} onPick={(r) => pickRack(r.placementId)} />
                )}
              </RefreshOverlay>
            )}
            <GrowingPager page={page} onPageChange={setPage} hasNext={racks.data?.hasNext} resetKey={q} testId="opname-count-racks-pager" />
          </Stack>
        )}

        {onRack && (
          <Stack ref={cardsRef} gap="card" minW="0" data-testid="opname-count-rack">
            {rack.isPending ? (
              <ListSkeleton rows={3} testId="opname-count-rack-loading" />
            ) : rack.isError || !here ? (
              <Text color="error.fg" data-testid="opname-count-rack-error">
                {rack.isError ? rpcError(rack.error) : t("opnameSession.detail.notFound")}
              </Text>
            ) : (
              <>
                {/* What a careless count costs, and what is counted — said while there is still something to count. */}
                {rows.length > 0 && !rackDone && (
                  <Alert.Root status="warning" size="sm" data-testid="opname-count-careful">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{t("opnameSession.count.carefulTitle")}</Alert.Title>
                      <Alert.Description>
                        <List.Root ps="4" gap="0.5">
                          <List.Item>{t("opnameSession.count.careful")}</List.Item>
                          <List.Item>{t("opnameSession.count.sellableOnly")}</List.Item>
                        </List.Root>
                      </Alert.Description>
                    </Alert.Content>
                  </Alert.Root>
                )}

                {rows.length === 0 && (
                  <EmptyHint
                    icon={PackageOpen}
                    title={t("opnameSession.count.rackEmpty")}
                    description={t("opnameSession.count.nothingExpected")}
                    testId="opname-count-nothing-expected"
                  />
                )}

                {rows.map((row) =>
                  layout === "stack" ? (
                    <CountRowCard key={row.id.toString()} row={row} teamId={teamId} product={productOf(row)} />
                  ) : (
                    <CountRowWide key={row.id.toString()} row={row} teamId={teamId} product={productOf(row)} layout={layout} />
                  ),
                )}
                <ImagePreview target={preview} onClose={() => setPreview(null)} />

                <AddFoundDialog
                  warehouseId={teamId}
                  sessionId={sessionId}
                  placementId={placementId}
                  rackCode={here.code}
                  open={adding}
                  onOpenChange={setAdding}
                />
              </>
            )}
          </Stack>
        )}

        {isMobile && here && (
          <FootActions
            menuLabel={t("opnameSession.count.actions")}
            testId="opname-count-foot"
            // Adding a product is an occasional act; leaving a finished rack is the next step.
            outlined={!rackDone}
            actions={acts()}
          />
        )}
      </Stack>
    </Flex>
  );
}
