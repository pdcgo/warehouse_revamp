import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  Flex,
  Heading,
  Span,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import {
  Building2,
  Package,
  PackageOpen,
  SearchX,
  Truck,
  UserRound,
} from "lucide-react";

import { rpcError } from "../../api/clients";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";
import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useProductsByIds } from "../../features/products/queries";
import { useActors } from "../../features/users/queries";
import {
  useStockRestockCreators,
  useStockRestocks,
} from "../../features/stock/queries";
import {
  RestockActions,
  stockRestockActions,
} from "../../features/stock/RestockActions";
import { RestockItemsCell } from "../../features/stock/RestockItemsCell";
import { RestockStatusBadge } from "../../features/stock/RestockStatusBadge";
import {
  STOCK_RESTOCK_TABS,
  stockRestockTab,
} from "../../features/stock/restockTabs";
import { CopyText } from "../../components/chrome/CopyText";
import {
  ALL_DATES,
  DateRangePicker,
  type DateRange,
  isAllDates,
  resolveRange,
} from "../../components/datetime/DateRangePicker";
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
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ProductSelect } from "../../components/products/ProductSelect";
import { ChoiceFilter } from "../../components/pickers/ChoiceFilter";
import { PersonFilterSelect } from "../../components/pickers/PersonFilterSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import {
  SortableHeader,
  type SortDirection,
} from "../../components/chrome/SortableHeader";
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

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const LIGHTS_UP = { _hover: { "& > td": { bg: "bg.muted" } } } as const;
const STATUS_CODEC = oneOfCodec(STOCK_RESTOCK_TABS.map((item) => item.value));
const SORT_CODEC = oneOfCodec<SortDirection>(["desc", "asc"]);

// StockRestockWarehousePage — the stock_thoni restocks coming TO this warehouse (docs/business/stock_thoni/
// restock_flow.md), in the look of the inbound restock list (tampilan-ikut-layar-yang-ada):
//
//   Incoming Restocks
//   [⌕ Search receipt or order ID] [🚚 All couriers ⌄] [📦 All products ⌄] [📅 Date created · All dates ⌄] [More Filters]
//                                   from team · raised by — under More Filters; the courier, then the product, fold there too
//                                   when the row has no room (FilterBar `fold`)
//   All Status · On the way · Arrived · Received · Cancelled
//   Restock  From          Products   Courier         Extra fee   Status       Created       Arrived     Actions
//   #601     Toko Anggrek  …          [JNE] JNE00… ⧉  —           [On the way] 2 Nov 14:47   —           [Mark Arrived]
//            by Ani
//
// THE WAREHOUSE SEES NO GOODS VALUE — what the team paid is its purchase. The one money on the row is the extra courier
// fee the warehouse noted at the door (Tandai Tiba), billed to the team. The row's acts are the warehouse's two:
// Mark Arrived while on the way, Place on Racks once arrived (Penempatan Rak).
export function StockRestockWarehousePage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [fromTeam, setFromTeam] = useUrlState("from", 0n, idCodec);
  const [productFilter, setProductFilter] = useUrlState("product", 0n, idCodec);
  const [creatorFilter, setCreatorFilter] = useUrlState("creator", 0n, idCodec);
  const [courierFilter, setCourierFilter] = useUrlState("courier", 0n, idCodec);
  // Newest first by default; oldest first is for the box that has waited longest.
  const [sortDir, setSortDir] = useUrlState("sort", "desc", SORT_CODEC);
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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const term = useDebounced(search.trim());
  const teamId = current?.teamId;
  const activeTab = stockRestockTab(tab);

  const { fromUnix, toUnix } = resolveRange(range);
  const query = useStockRestocks({
    teamId,
    q: term,
    statuses: activeTab.statuses,
    filter: {
      fromTeamId: fromTeam,
      skuId: productFilter,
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
  const restocks = useMemo(() => query.data?.restocks ?? [], [query.data]);
  const totalItems = query.data?.totalItems ?? 0;
  const error = query.isError ? rpcError(query.error) : "";

  const teams =
    useTeamsByIds({ ids: restocks.map((r) => r.teamId) }).data ?? {};
  const couriers = useShipmentChannelsByIds(
    restocks.map((r) => r.shippingId),
  ).data;
  const products = useProductsByIds({
    teamId,
    productIds: restocks.flatMap((r) => r.skuIds),
  }).data;
  const actors = useActors(restocks.map((r) => r.createdBy)).data;
  const creators = useStockRestockCreators(teamId);

  const ids = [fromTeam, productFilter, creatorFilter, courierFilter];
  const filtering =
    (search.trim() !== "" ? 1 : 0) +
    ids.filter((id) => id !== 0n).length +
    (isAllDates(range) ? 0 : 1);
  const moreCount = [fromTeam, creatorFilter].filter((id) => id !== 0n).length;
  const narrowed =
    term !== "" || ids.some((id) => id !== 0n) || !isAllDates(range);

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setFromTeam(0n);
      setProductFilter(0n);
      setCreatorFilter(0n);
      setCourierFilter(0n);
      setRange(ALL_DATES);
      setDateType("created");
    });
  const sortBy = (dir: SortDirection) => refilter(() => setSortDir(dir));
  const open = (r: Restock) => navigate(`/stock/restock/${r.id}`);
  const teamName = (id: bigint) =>
    teams[id.toString()]?.name ??
    t("stock.restockList.teamRef", { id: id.toString() });
  const by = (r: Restock) =>
    personName(
      actors?.get(r.createdBy.toString()),
      t("stock.restockDetail.userRef", { id: r.createdBy.toString() }),
    );
  const unix = (ts?: { seconds: bigint }) => ts?.seconds ?? 0n;

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("stock.restockList.inboundTitle")}</Heading>
        <Text color="fg.muted">{t("stock.restockList.selectTeam")}</Text>
      </Stack>
    );
  }

  const extraFee = (r: Restock) =>
    r.additionalShippingFee > 0n ? (
      <Span whiteSpace="nowrap" data-testid={`restock-extra-fee-${r.id}`}>
        {formatRupiah(r.additionalShippingFee)}
      </Span>
    ) : (
      <Span color="fg.muted" data-testid={`restock-extra-fee-${r.id}`}>
        —
      </Span>
    );

  // The courier and the receipt — how the box is found at the door. The receipt is copyable.
  const shipment = (r: Restock) => (
    <Stack gap="0" align="start" minW="0">
      <ShipmentChannelBadge
        channelId={r.shippingId}
        channel={couriers?.get(r.shippingId.toString())}
      />
      <CopyText
        value={r.receipt}
        highlight={term}
        mono
        maxW="10rem"
        testId={`restock-receipt-${r.id}`}
      />
    </Stack>
  );

  const whenCell = (at: bigint, testId: string) =>
    at > 0n ? (
      <Span fontSize="xs" whiteSpace="nowrap" data-testid={testId}>
        {formatUnixDateTimeShort(at)}
      </Span>
    ) : (
      <Span color="fg.muted" data-testid={testId}>
        —
      </Span>
    );

  const actions = (r: Restock, variant: "row") =>
    teamId !== undefined && (
      <RestockActions
        side="warehouse"
        restock={r}
        teamId={teamId}
        variant={variant}
      />
    );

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
          icon={PackageOpen}
          title={
            wholeList
              ? t("stock.restockList.inboundEmpty")
              : t("stock.restockList.emptyStatus", {
                  status: t(activeTab.labelKey).toLowerCase(),
                })
          }
          description={
            wholeList ? t("stock.restockList.inboundEmptyHint") : undefined
          }
          testId="restock-list-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH RESTOCK AS A BLOCK — which and where it has got to, from whom, the box at the door, what is
      // in it, then the acts at the door, named.
      return (
        <Stack gap="3" data-testid="restock-list-table">
          {restocks.map((r) => (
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
              <Flex align="center" gap="2" wrap="wrap">
                <Text fontWeight="bold">#{r.id.toString()}</Text>
                <RestockStatusBadge
                  status={r.status}
                  testId={`restock-status-${r.id}`}
                />
                <Text
                  fontSize="xs"
                  color="fg.muted"
                  ms="auto"
                  whiteSpace="nowrap"
                >
                  {formatUnixDateTimeShort(unix(r.createdAt))}
                </Text>
              </Flex>
              <Text fontSize="sm" truncate data-testid={`restock-from-${r.id}`}>
                {teamName(r.teamId)}
                <Span fontSize="xs" color="fg.muted">
                  {" · "}
                  {t("stock.restockList.by", { name: by(r) })}
                </Span>
              </Text>
              <Box onClick={(e) => e.stopPropagation()}>{shipment(r)}</Box>
              <RestockItemsCell restock={r} products={products} />
              {r.additionalShippingFee > 0n && (
                <Text fontSize="sm" color="fg.muted">
                  {t("stock.restockList.col.extraFee")} {extraFee(r)}
                </Text>
              )}
              {stockRestockActions("warehouse", r.status).length > 0 && (
                <Flex justify="end" pt="1">
                  {actions(r, "row")}
                </Flex>
              )}
            </Stack>
          ))}
        </Stack>
      );
    }

    return (
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="restock-list-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>
                {t("stock.restockList.col.restock")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.from")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.products")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.courier")}
              </Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">
                {t("stock.restockList.col.extraFee")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>
                {t("stock.restockList.col.status")}
              </Table.ColumnHeader>
              <SortableHeader
                column="createdAt"
                label={t("stock.restockList.col.created")}
                sort={{ by: "createdAt", dir: sortDir }}
                onSortChange={(next) => sortBy(next.dir)}
                testId="restock-inbound-sort-created"
              />
              <Table.ColumnHeader>
                {t("stock.restockList.col.arrived")}
              </Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">
                {t("stock.restockList.col.actions")}
              </Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {restocks.map((r) => (
              <Table.Row
                key={r.id.toString()}
                data-testid={`restock-row-${r.id}`}
                cursor="pointer"
                css={LIGHTS_UP}
                onClick={() => open(r)}
              >
                <Table.Cell>
                  <Span fontWeight="medium">#{r.id.toString()}</Span>
                </Table.Cell>
                {/* FROM: the team, then who raised it, small under it — one context, two lines. */}
                <Table.Cell minW="36" data-testid={`restock-from-${r.id}`}>
                  <Stack gap="0" minW="0">
                    <Span lineClamp={1}>{teamName(r.teamId)}</Span>
                    <Span
                      fontSize="xs"
                      color="fg.muted"
                      lineClamp={1}
                      data-testid={`restock-created-by-${r.id}`}
                    >
                      {t("stock.restockList.by", { name: by(r) })}
                    </Span>
                  </Stack>
                </Table.Cell>
                <Table.Cell>
                  <RestockItemsCell restock={r} products={products} />
                </Table.Cell>
                <Table.Cell onClick={(e) => e.stopPropagation()}>
                  {shipment(r)}
                </Table.Cell>
                <Table.Cell textAlign="end">{extraFee(r)}</Table.Cell>
                <Table.Cell>
                  <RestockStatusBadge
                    status={r.status}
                    testId={`restock-status-${r.id}`}
                  />
                </Table.Cell>
                <Table.Cell>
                  {whenCell(unix(r.createdAt), `restock-created-${r.id}`)}
                </Table.Cell>
                <Table.Cell>
                  {whenCell(unix(r.arrivedAt), `restock-arrived-${r.id}`)}
                </Table.Cell>
                <Table.Cell textAlign="end">{actions(r, "row")}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="restock-inbound-page"
    >
      <Stack gap="0">
        <Heading size="md">{t("stock.restockList.inboundTitle")}</Heading>
        <Text fontSize="sm" color="fg.muted">
          {t("stock.restockList.inboundSubtitle")}
        </Text>
      </Stack>

      <FilterBar
        testId="restock-inbound-filter"
        active={filtering > 0}
        count={filtering}
        onClear={clearFilters}
        // The selling list's filters, less its destination, paying account and supplier (owner: *"filterannya samakan
        // dengan yang ada di selling serta tambahkan filter tim dan cs yang membuat restockan"*). The courier and the
        // product stay in the strip while it has room, the product folding first.
        fold={[
          {
            active: courierFilter > 0n,
            node: (
              <FilterField
                w="15rem"
                testId="restock-inbound-courier-filter"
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
                testId="restock-inbound-product-filter"
                icon={Package}
              >
                {/* The products on the restocks sent here, any team's — never a catalogue a warehouse may not browse. */}
                <ProductSelect
                  teamId={current.teamId}
                  scope="restock"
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
        moreCount={moreCount}
        more={
          <>
            {/* WHO THE GOODS ARE COMING FROM — selling teams only; restock_flow.md's `team_id`. */}
            <FilterField
              w="15rem"
              testId="restock-inbound-from"
              icon={Building2}
            >
              <TeamSelect
                value={fromTeam > 0n ? fromTeam : undefined}
                teamType={TeamType.SELLING}
                showType={false}
                placeholder={t("stock.restockList.fromAll")}
                onChange={(id) => refilter(() => setFromTeam(id))}
              />
            </FilterField>
            {/* The team's CS who raised it — the people on these rows (a-who-filter-lists-the-people-on-its-rows). */}
            <FilterField
              w="15rem"
              testId="restock-inbound-created-by-filter"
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
          testId="restock-inbound-search"
        />
        <FilterField w="auto">
          <DateRangePicker<RestockDateTypeKey>
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={dateFields}
            field={dateType}
            onFieldChange={(v) => refilter(() => setDateType(v))}
            testId="restock-inbound-date"
          />
        </FilterField>
        {/* No headings to tap on a phone, so the sort moves into the filter sheet (a-table-sorts-from-its-headings). */}
        {isMobile && (
          <FilterField testId="restock-inbound-sort-field">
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
              testId="restock-inbound-sort"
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
              testId="restock-inbound-pager"
            />
          </Stack>
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
