import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  Flex,
  HStack,
  Heading,
  Icon,
  Span,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import {
  ClipboardList,
  Factory,
  Package,
  Landmark,
  Plus,
  SearchX,
  Store,
  Truck,
  UserRound,
  Warehouse,
} from "lucide-react";

import { rpcError } from "../../api/clients";
import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useProductsByIds } from "../../features/products/queries";
import { useSuppliersByIds } from "../../features/suppliers/queries";
import type { SupplierRecord } from "../../features/suppliers/adapt";
import { useActors } from "../../features/users/queries";
import { DeletedBadge } from "../../components/badges/DeletedBadge";
import {
  useStockRestockCreators,
  useStockRestocks,
} from "../../features/stock/queries";
import { useSupplierChannels } from "../../features/suppliers/queries";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ProductSelect } from "../../components/products/ProductSelect";
import { SupplierSelect } from "../../components/pickers/SupplierSelect";
import { ChoiceFilter } from "../../components/pickers/ChoiceFilter";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { PersonFilterSelect } from "../../components/pickers/PersonFilterSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import {
  ALL_DATES,
  DateRangePicker,
  isAllDates,
  resolveRange,
} from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import {
  SortableHeader,
  type SortDirection,
} from "../../components/chrome/SortableHeader";
import { RestockActions } from "../../features/stock/RestockActions";
import { RestockItemsCell } from "../../features/stock/RestockItemsCell";
import { RestockStatusBadge } from "../../features/stock/RestockStatusBadge";
import {
  STOCK_RESTOCK_TABS,
  stockRestockTab,
} from "../../features/stock/restockTabs";
import { CompactActions } from "../../components/chrome/CompactActions";
import { CopyText } from "../../components/chrome/CopyText";
import {
  FilterBar,
  FilterField,
  FilterSearch,
} from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { TeamItem } from "../../components/entity/TeamItem";
import {
  RESTOCK_DATE_TYPE_CODEC,
  type RestockDateTypeKey,
  restockDateTypeProto,
  useRestockDateFields,
} from "../../features/stock/restockDateTypes";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDateTimeShort } from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import { PRESSABLE } from "../../lib/motion";
import { personName } from "../../lib/users";
import { useDebounced } from "../../lib/useDebounced";
import {
  dateRangeCodec,
  idCodec,
  oneOfCodec,
  textCodec,
  useUrlState,
} from "../../lib/urlState";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const SORT_CODEC = oneOfCodec<SortDirection>(["desc", "asc"]);
const LIGHTS_UP = { _hover: { "& > td": { bg: "bg.muted" } } } as const;
const STATUS_CODEC = oneOfCodec(STOCK_RESTOCK_TABS.map((item) => item.value));
const REFERENCE_MAX_W = "10rem";

/** What the team paid for a restock — goods plus shipping. Never the extra courier fee, which is billed on its own. */
const valueOf = (r: Restock) => r.itemsTotal + r.shippingFee;

// StockRestockSellingPage — a SELLING TEAM's own stock_thoni restocks (docs/business/stock_thoni/restock_flow.md), in the
// look of the restock list as a buyer sees it (tampilan-ikut-layar-yang-ada):
//
//   Restock                                                                   [+ New Restock]
//   [⌕ Search receipt or order ID] [All products ⌄] [📅 All dates ⌄] [⚙ More Filters · 2]   Clear Filters
//                                    warehouse · supplier · store · paid from · raised by · courier — under More Filters
//   All Status · On the way · Arrived · Received · Cancelled
//   Reference      Supplier   Warehouse   Products   Total   Courier   Status   Created       Received   ⋯
//   Order ID … ⧉                                                                 2 Nov 14:47   —
//   Receipt … ⧉                                                                  by Ani
//
// The value is goods + shipping — what the paying account was charged (restock_flow.md's `total` and `shipping_fee`).
// The ⋯ offers Cancel while the restock is still on its way, nothing after (Catat Pembatalan). The list is the server's:
// the search and the status tab are sent, never applied to the loaded page.
export function StockRestockSellingPage() {
  const { current } = useTeam();
  const writable = canWrite(current);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // restock_flow.md "Cari restock" — every filter in the URL (a-lists-filters-live-in-the-url); 0n / ALL_DATES = any.
  const [warehouseFilter, setWarehouseFilter] = useUrlState(
    "warehouse",
    0n,
    idCodec,
  );
  const [productFilter, setProductFilter] = useUrlState("product", 0n, idCodec);
  const [supplierFilter, setSupplierFilter] = useUrlState(
    "supplier",
    0n,
    idCodec,
  );
  const [storeFilter, setStoreFilter] = useUrlState("store", 0n, idCodec);
  const [paidFromFilter, setPaidFromFilter] = useUrlState(
    "paidFrom",
    0n,
    idCodec,
  );
  const [creatorFilter, setCreatorFilter] = useUrlState("creator", 0n, idCodec);
  const [courierFilter, setCourierFilter] = useUrlState("courier", 0n, idCodec);
  const [range, setRange] = useUrlState<DateRange>(
    "range",
    ALL_DATES,
    dateRangeCodec,
  );
  const [dateType, setDateType] = useUrlState<RestockDateTypeKey>(
    "date",
    "created",
    RESTOCK_DATE_TYPE_CODEC,
  );
  const dateFields = useRestockDateFields();
  // Newest first by default; oldest first is for chasing a delivery that is late.
  const [sortDir, setSortDir] = useUrlState("sort", "desc", SORT_CODEC);
  const term = useDebounced(search.trim());
  const teamId = current?.teamId;
  const activeTab = stockRestockTab(tab);

  const { fromUnix, toUnix } = resolveRange(range);
  const query = useStockRestocks({
    teamId,
    q: term,
    statuses: activeTab.statuses,
    filter: {
      warehouseId: warehouseFilter,
      skuId: productFilter,
      supplierId: supplierFilter,
      supplierChannelId: storeFilter,
      paymentId: paidFromFilter,
      createdBy: creatorFilter,
      shippingId: courierFilter,
      fromUnix,
      toUnix,
      dateType: restockDateTypeProto[dateType],
      sortType: sortDir === "asc" ? CommonSortType.ASC : CommonSortType.DESC,
    },
    page,
    pageSize,
  });
  const creators = useStockRestockCreators(teamId);
  // The store filter offers the picked supplier's stores — a supplier keeps a few, so a plain list (ChoiceFilter).
  const stores =
    useSupplierChannels({ teamId, supplierId: supplierFilter }).data ?? [];
  const restocks = useMemo(() => query.data?.restocks ?? [], [query.data]);
  const totalItems = query.data?.totalItems ?? 0;
  const error = query.isError ? rpcError(query.error) : "";

  // The names the id columns need, one read each for the page.
  const warehouses =
    useTeamsByIds({ ids: restocks.map((r) => r.warehouseId) }).data ?? {};
  const couriers = useShipmentChannelsByIds(
    restocks.map((r) => r.shippingId),
  ).data;
  const products = useProductsByIds({
    teamId,
    productIds: restocks.flatMap((r) => r.skuIds),
  }).data;
  const supplierRead = useSuppliersByIds({
    teamId,
    supplierIds: restocks.flatMap((r) => r.supplierIds),
  });
  const suppliers: Record<string, SupplierRecord> = Object.fromEntries(
    supplierRead.data ?? [],
  );
  const actors = useActors(restocks.map((r) => r.createdBy)).data;

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }
  // How many filters narrow the list — the phone's Filter count, and what puts Clear on screen. The sort narrows nothing.
  const ids = [
    warehouseFilter,
    productFilter,
    supplierFilter,
    storeFilter,
    paidFromFilter,
    creatorFilter,
    courierFilter,
  ];
  const filtering =
    (search.trim() !== "" ? 1 : 0) +
    ids.filter((id) => id !== 0n).length +
    (isAllDates(range) ? 0 : 1);
  const moreCount = [
    warehouseFilter,
    supplierFilter,
    storeFilter,
    paidFromFilter,
    creatorFilter,
  ].filter((id) => id !== 0n).length;
  // What the rows on screen were asked with, which is what "nothing matches" is about.
  const narrowed =
    term !== "" || ids.some((id) => id !== 0n) || !isAllDates(range);
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setWarehouseFilter(0n);
      setProductFilter(0n);
      setSupplierFilter(0n);
      setStoreFilter(0n);
      setPaidFromFilter(0n);
      setCreatorFilter(0n);
      setCourierFilter(0n);
      setRange(ALL_DATES);
      setDateType("created");
    });
  const sortBy = (dir: SortDirection) => refilter(() => setSortDir(dir));
  const newRestock = () => navigate("/stock/restock/new");
  const open = (r: Restock) => navigate(`/stock/restock/${r.id}`);
  const by = (r: Restock) =>
    personName(
      actors?.get(r.createdBy.toString()),
      t("stock.restockDetail.userRef", { id: r.createdBy.toString() }),
    );

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("stock.restockList.sellingTitle")}</Heading>
        <Text color="fg.muted">{t("stock.restockList.selectTeam")}</Text>
      </Stack>
    );
  }

  // WHO IT WAS BOUGHT FROM — the first supplier, and how many others the lines name. The name alone: a row carries no
  // store ids, so a store line here could only guess "offline"; the detail page names each line's store.
  function supplierCell(r: Restock) {
    const [first, ...rest] = r.supplierIds;
    if (first === undefined) return <Span color="fg.muted">—</Span>;
    const supplier = suppliers[first.toString()];

    return (
      <HStack gap="1.5" minW="0">
        <Span fontSize="sm" fontWeight="medium" lineClamp={1}>
          {supplier?.name ??
            t("restock.lineSupplier.unknownSupplier", { id: first.toString() })}
        </Span>
        {supplier?.deleted && <DeletedBadge />}
        {rest.length > 0 && (
          <Span
            fontSize="xs"
            color="fg.muted"
            whiteSpace="nowrap"
            flexShrink={0}
          >
            {t("stock.restockList.moreSuppliers", { count: rest.length })}
          </Span>
        )}
      </HStack>
    );
  }

  const unix = (ts?: { seconds: bigint }) => ts?.seconds ?? 0n;

  function list() {
    if (restocks.length === 0 && !error) {
      if (narrowed) {
        return (
          <EmptyHint
            icon={SearchX}
            title={t("stock.restockList.none")}
            description={t("emptyHint.noMatch")}
            action={
              <Button
                variant="outline"
                colorPalette="gray"
                onClick={clearFilters}
              >
                {t("common.clearFilters")}
              </Button>
            }
            testId="restock-list-empty"
          />
        );
      }
      const wholeList = activeTab.statuses.length === 0;
      return (
        <EmptyHint
          icon={ClipboardList}
          title={
            wholeList
              ? t("stock.restockList.empty")
              : t("stock.restockList.emptyStatus", {
                  status: t(activeTab.labelKey).toLowerCase(),
                })
          }
          description={wholeList ? t("stock.restockList.emptyHint") : undefined}
          action={
            wholeList && writable ? (
              <Button colorPalette="brand" onClick={newRestock}>
                <Icon as={Plus} boxSize="4" />
                {t("stock.restockList.new")}
              </Button>
            ) : undefined
          }
          testId="restock-list-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH RESTOCK AS FOUR LINES — the reference and the value, the receipt and the pieces, from whom
      // to where, then where it has got to.
      return (
        <Stack gap="3" data-testid="restock-list-table">
          {restocks.map((r) => {
            const orderId = (r.orderId ?? "").trim();
            return (
              <Stack
                key={r.id.toString()}
                data-testid={`restock-row-${r.id}`}
                borderWidth="1px"
                borderRadius="md"
                p="4"
                gap="2"
                {...PRESSABLE}
                onClick={() => open(r)}
              >
                <Flex align="baseline" justify="space-between" gap="3">
                  <HStack gap="1" minW="0" fontWeight="bold">
                    {orderId !== "" ? (
                      <CopyText
                        value={orderId}
                        highlight={term}
                        maxW="9.5rem"
                        testId={`restock-order-id-${r.id}`}
                      />
                    ) : (
                      <Span>#{r.id.toString()}</Span>
                    )}
                  </HStack>
                  <Text
                    fontWeight="bold"
                    whiteSpace="nowrap"
                    data-testid={`restock-value-${r.id}`}
                  >
                    {formatRupiah(valueOf(r))}
                  </Text>
                </Flex>
                <Flex
                  align="baseline"
                  justify="space-between"
                  gap="3"
                  fontSize="sm"
                  color="fg.muted"
                >
                  <HStack gap="1" minW="0">
                    <Span fontSize="xs" flexShrink={0}>
                      {t("stock.restockList.receiptLabel")}
                    </Span>
                    <CopyText
                      value={r.receipt}
                      highlight={term}
                      mono
                      maxW="9.5rem"
                      testId={`restock-receipt-${r.id}`}
                    />
                  </HStack>
                  <Span whiteSpace="nowrap">
                    {t("stock.restockList.pcs", { n: r.unitCount.toString() })}
                  </Span>
                </Flex>
                <Text fontSize="sm" color="fg.muted" truncate>
                  {suppliers[r.supplierIds[0]?.toString() ?? ""]?.name ?? "—"}
                  {" · "}
                  {warehouses[r.warehouseId.toString()]?.name ??
                    `#${r.warehouseId}`}
                </Text>
                <Flex align="center" gap="2">
                  <RestockStatusBadge
                    status={r.status}
                    testId={`restock-status-${r.id}`}
                  />
                  <Text
                    fontSize="xs"
                    color="fg.muted"
                    flex="1"
                    minW="0"
                    truncate
                  >
                    {formatUnixDateTimeShort(unix(r.createdAt))} · {by(r)}
                  </Text>
                  {teamId !== undefined && (
                    <RestockActions
                      side="selling"
                      restock={r}
                      teamId={teamId}
                      variant="menu"
                    />
                  )}
                </Flex>
              </Stack>
            );
          })}
        </Stack>
      );
    }

    return (
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="restock-list-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>
                {t("stock.restockList.col.reference")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.supplier")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.warehouse")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.products")}
              </Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">
                {t("stock.restockList.col.total")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.courier")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.status")}
              </Table.ColumnHeader>
              <SortableHeader
                column="createdAt"
                label={t("stock.restockList.col.created")}
                sort={{ by: "createdAt", dir: sortDir }}
                onSortChange={(next) => sortBy(next.dir)}
                testId="restock-sort-created"
              />
              <Table.ColumnHeader>
                {t("stock.restockList.col.approved")}
              </Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">
                {t("stock.restockList.col.actions")}
              </Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {restocks.map((r) => {
              const warehouse = warehouses[r.warehouseId.toString()];
              const orderId = (r.orderId ?? "").trim();
              const approvedAt = unix(r.approvedAt);
              return (
                <Table.Row
                  key={r.id.toString()}
                  data-testid={`restock-row-${r.id}`}
                  cursor="pointer"
                  css={LIGHTS_UP}
                  onClick={() => open(r)}
                >
                  {/* The two numbers people quote — the store's order id and the courier's receipt, each copyable. */}
                  <Table.Cell data-testid={`restock-reference-${r.id}`}>
                    <Stack gap="0" minW="0" align="start">
                      {orderId !== "" && (
                        <HStack gap="1" fontSize="xs" minW="0" maxW="full">
                          <Span color="fg.muted" flexShrink={0}>
                            {t("stock.restockList.orderIdLabel")}
                          </Span>
                          <CopyText
                            value={orderId}
                            highlight={term}
                            fontSize="xs"
                            maxW={REFERENCE_MAX_W}
                            testId={`restock-order-id-${r.id}`}
                          />
                        </HStack>
                      )}
                      <HStack gap="1" fontSize="xs" minW="0" maxW="full">
                        <Span color="fg.muted" flexShrink={0}>
                          {t("stock.restockList.receiptLabel")}
                        </Span>
                        <CopyText
                          value={r.receipt}
                          highlight={term}
                          mono
                          maxW={REFERENCE_MAX_W}
                          testId={`restock-receipt-${r.id}`}
                        />
                      </HStack>
                    </Stack>
                  </Table.Cell>
                  <Table.Cell
                    minW="44"
                    data-testid={`restock-supplier-${r.id}`}
                  >
                    {supplierCell(r)}
                  </Table.Cell>
                  <Table.Cell
                    minW="52"
                    data-testid={`restock-warehouse-${r.id}`}
                  >
                    <TeamItem
                      team={{
                        teamId: r.warehouseId,
                        teamName: warehouse?.name,
                        teamType: warehouse?.type,
                        imageUrl: warehouse?.imageUrl,
                      }}
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <RestockItemsCell restock={r} products={products} />
                  </Table.Cell>
                  <Table.Cell
                    textAlign="end"
                    whiteSpace="nowrap"
                    data-testid={`restock-value-${r.id}`}
                  >
                    {formatRupiah(valueOf(r))}
                  </Table.Cell>
                  <Table.Cell>
                    <ShipmentChannelBadge
                      channelId={r.shippingId}
                      channel={couriers?.get(r.shippingId.toString())}
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <RestockStatusBadge
                      status={r.status}
                      testId={`restock-status-${r.id}`}
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <Stack gap="0">
                      <Span fontSize="xs" whiteSpace="nowrap">
                        {formatUnixDateTimeShort(unix(r.createdAt))}
                      </Span>
                      <Span
                        fontSize="xs"
                        color="fg.muted"
                        whiteSpace="nowrap"
                        data-testid={`restock-created-by-${r.id}`}
                      >
                        {t("stock.restockList.by", { name: by(r) })}
                      </Span>
                    </Stack>
                  </Table.Cell>
                  <Table.Cell>
                    {approvedAt > 0n ? (
                      <Span
                        fontSize="xs"
                        whiteSpace="nowrap"
                        data-testid={`restock-approved-${r.id}`}
                      >
                        {formatUnixDateTimeShort(approvedAt)}
                      </Span>
                    ) : (
                      <Span color="fg.muted">—</Span>
                    )}
                  </Table.Cell>
                  <Table.Cell textAlign="end">
                    {teamId !== undefined && (
                      <RestockActions
                        side="selling"
                        restock={r}
                        teamId={teamId}
                        variant="menu"
                      />
                    )}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="restock-selling-page"
    >
      <Flex align="center" gap="card">
        <Heading size="md" flex="1" minW="0">
          {t("stock.restockList.sellingTitle")}
        </Heading>
        {writable &&
          (isMobile ? (
            <CompactActions
              menuLabel={t("stock.restockList.actions")}
              actions={[
                {
                  id: "create",
                  label: t("stock.restockList.new"),
                  icon: Plus,
                  primary: true,
                  testId: "open-create-restock",
                  onClick: newRestock,
                },
              ]}
            />
          ) : (
            <Button
              size="xs"
              colorPalette="brand"
              data-testid="open-create-restock"
              onClick={newRestock}
            >
              <Icon as={Plus} boxSize="4" />
              {t("stock.restockList.new")}
            </Button>
          ))}
      </Flex>

      <FilterBar
        testId="restock-filter"
        active={filtering > 0}
        count={filtering}
        onClear={clearFilters}
        // In the strip while the row has room — the product folds under More Filters first, then the courier (owner: *"pada
        // layar yang kondisinya dia wrap kebawah maka masukan ke Filter Lainnya"*). The courier is never put there for good
        // (owner: *"filter pilihan kurir jangan diletakkan di Filter lainnya"*).
        fold={[
          {
            active: courierFilter > 0n,
            node: (
              <FilterField
                w="15rem"
                testId="restock-courier-filter"
                icon={Truck}
              >
                <ShipmentChannelSelect
                  value={courierFilter > 0n ? courierFilter : undefined}
                  placeholder={t("stock.restockList.filter.courierAll")}
                  onChange={(id) => refilter(() => setCourierFilter(id))}
                />
              </FilterField>
            ),
          },
          {
            active: productFilter > 0n,
            node: (
              <FilterField
                w="15rem"
                testId="restock-product-filter"
                icon={Package}
              >
                {/* A restock carries only this team's own products (Periksa item terlampir), so the team's catalogue. */}
                <ProductSelect
                  teamId={current.teamId}
                  value={productFilter}
                  placeholder={t("stock.restockList.filter.productAll")}
                  onChange={(p) =>
                    refilter(() => setProductFilter(p?.id ?? 0n))
                  }
                />
              </FilterField>
            ),
          },
        ]}
        // Used now and then — behind More Filters, so the strip keeps one row of what is used every visit.
        moreCount={moreCount}
        more={
          <>
            <FilterField
              w="15rem"
              testId="restock-warehouse-filter"
              icon={Warehouse}
            >
              <TeamSelect
                value={warehouseFilter > 0n ? warehouseFilter : undefined}
                teamType={TeamType.WAREHOUSE}
                showType={false}
                placeholder={t("stock.restockList.filter.warehouseAll")}
                onChange={(id) => refilter(() => setWarehouseFilter(id))}
              />
            </FilterField>
            <FilterField
              w="15rem"
              testId="restock-supplier-filter"
              icon={Factory}
            >
              {/* shortcut: this team's own suppliers only — a line bought from another team's supplier cannot be picked here;
              upgrade to an every-team search once SupplierSearchSelect can clear and show a prefilled pick. */}
              <SupplierSelect
                teamId={current.teamId}
                value={supplierFilter}
                placeholder={t("stock.restockList.filter.supplierAll")}
                onChange={(id) =>
                  refilter(() => {
                    setSupplierFilter(id);
                    setStoreFilter(0n);
                  })
                }
              />
            </FilterField>
            {supplierFilter > 0n && (
              <FilterField w="13rem" testId="restock-store-filter" icon={Store}>
                <ChoiceFilter
                  value={storeFilter > 0n ? storeFilter.toString() : undefined}
                  options={stores.map((s) => ({
                    value: s.id.toString(),
                    label: s.name,
                  }))}
                  placeholder={t("stock.restockList.filter.storeAll")}
                  onChange={(v) =>
                    refilter(() => setStoreFilter(v ? BigInt(v) : 0n))
                  }
                  testId="restock-store"
                />
              </FilterField>
            )}
            <FilterField
              w="15rem"
              testId="restock-paid-from-filter"
              icon={Landmark}
            >
              <FinancialAccountSelect
                teamId={current.teamId}
                value={paidFromFilter}
                placeholder={t("stock.restockList.filter.paidFromAll")}
                onChange={(id) => refilter(() => setPaidFromFilter(id))}
              />
            </FilterField>
            <FilterField
              w="15rem"
              testId="restock-created-by-filter"
              icon={UserRound}
            >
              <PersonFilterSelect
                people={creators.data}
                error={creators.isError}
                value={creatorFilter > 0n ? creatorFilter : undefined}
                placeholder={t("stock.restockList.filter.createdByAll")}
                onChange={(id) => refilter(() => setCreatorFilter(id ?? 0n))}
              />
            </FilterField>
          </>
        }
      >
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("stock.restockList.search")}
          testId="restock-search"
        />
        <FilterField w="auto">
          <DateRangePicker<RestockDateTypeKey>
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={dateFields}
            field={dateType}
            onFieldChange={(v) => refilter(() => setDateType(v))}
            testId="restock-date"
          />
        </FilterField>
        {/* No headings to tap on a phone, so the sort moves into the filter sheet (a-table-sorts-from-its-headings). */}
        {isMobile && (
          <FilterField testId="restock-sort-field">
            <ChoiceFilter
              value={sortDir === "asc" ? "asc" : undefined}
              options={[
                {
                  value: "asc",
                  label: t("stock.restockList.filter.oldestFirst"),
                },
              ]}
              placeholder={t("stock.restockList.filter.newestFirst")}
              onChange={(v) => sortBy(v ?? "desc")}
              testId="restock-sort"
            />
          </FilterField>
        )}
      </FilterBar>

      <Tabs.Root
        value={tab}
        onValueChange={(e) => refilter(() => setTab(e.value))}
      >
        <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden">
          {STOCK_RESTOCK_TABS.map((item) => (
            <Tabs.Trigger
              key={item.value}
              value={item.value}
              flexShrink={0}
              data-testid={`restock-tab-${item.value}`}
            >
              {t(item.labelKey)}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value={tab}>
          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="restock-list-error">
                {error}
              </Text>
            )}

            {query.isPending ? (
              <ListSkeleton testId="restock-list-loading" />
            ) : (
              <Box animationStyle="swap">
                <RefreshOverlay busy={query.isFetching && !query.isPending}>
                  {list()}
                </RefreshOverlay>
              </Box>
            )}

            <GrowingPager
              page={page}
              onPageChange={setPage}
              hasNext={
                query.isPlaceholderData
                  ? undefined
                  : page * pageSize < totalItems
              }
              resetKey={[
                tab,
                term,
                ...ids,
                dateRangeCodec.encode(range),
                dateType,
                sortDir,
                pageSize,
              ].join("|")}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              testId="restock-pager"
            />
          </Stack>
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
