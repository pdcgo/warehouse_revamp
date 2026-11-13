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
import { PackageOpen, SearchX } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useProductsByIds } from "../../features/products/queries";
import { useActors } from "../../features/users/queries";
import { useStockRestocks } from "../../features/stock/queries";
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
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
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
import { TeamSelect } from "../../components/teams/TeamSelect";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDateTimeShort } from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import { PRESSABLE } from "../../lib/motion";
import { personName } from "../../lib/users";
import { useDebounced } from "../../lib/useDebounced";
import {
  idCodec,
  oneOfCodec,
  textCodec,
  useUrlState,
} from "../../lib/urlState";
import { RESTOCK_INBOUND_PENDING } from "./pending";

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const LIGHTS_UP = { _hover: { "& > td": { bg: "bg.muted" } } } as const;
const STATUS_CODEC = oneOfCodec(STOCK_RESTOCK_TABS.map((item) => item.value));

// StockRestockWarehousePage — the stock_thoni restocks coming TO this warehouse (docs/business/stock_thoni/
// restock_flow.md), in the look of the inbound restock list (tampilan-ikut-layar-yang-ada):
//
//   Incoming Restocks
//   [⌕ Search receipt or order ID] [From every team ⌄]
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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const term = useDebounced(search.trim());
  const teamId = current?.teamId;
  const activeTab = stockRestockTab(tab);

  const query = useStockRestocks({
    teamId,
    q: term,
    statuses: activeTab.statuses,
    filter: { fromTeamId: fromTeam },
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

  const filtering = (search.trim() !== "" ? 1 : 0) + (fromTeam !== 0n ? 1 : 0);
  const narrowed = term !== "" || fromTeam !== 0n;

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setFromTeam(0n);
    });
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
  const proofMark = (
    <NotImplemented list={RESTOCK_INBOUND_PENDING} id="proof" />
  );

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
        proofMark={proofMark}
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
              <Table.ColumnHeader>
                {t("stock.restockList.col.created")}
              </Table.ColumnHeader>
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

      <NotImplementedSummary list={RESTOCK_INBOUND_PENDING} />

      <FilterBar
        testId="restock-inbound-filter"
        active={filtering > 0}
        count={filtering}
        onClear={clearFilters}
      >
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("stock.restockList.search")}
          testId="restock-inbound-search"
        />
        {/* WHO THE GOODS ARE COMING FROM — selling teams only; restock_flow.md's `team_id`. */}
        <FilterField w="15rem" testId="restock-inbound-from">
          <TeamSelect
            value={fromTeam > 0n ? fromTeam : undefined}
            teamType={TeamType.SELLING}
            showType={false}
            placeholder={t("stock.restockList.fromAll")}
            onChange={(id) => refilter(() => setFromTeam(id))}
          />
        </FilterField>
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
              resetKey={[tab, term, fromTeam, pageSize].join("|")}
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
