import { Fragment, useState } from "react";
import { personName } from "../../lib/users";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Box, Button, Flex, HStack, Heading, Icon, Spacer, Spinner, Span, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { ArrowLeftRight, ArrowRight, Plus, SearchX } from "lucide-react";

import { rpcError } from "../../api/clients";
import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useWarehouseTransfers } from "../../features/warehouseTransfer/queries";
import { TRANSFER_STATUS_TABS, transferTab } from "../../features/warehouseTransfer/statusTabs";
import { TRANSFER_PATH, problemUnits } from "../../features/warehouseTransfer/summary";
import { TransferItemsCell } from "../../features/warehouseTransfer/TransferItemsCell";
import { SellingTransferRowMenu, SellingTransferRowMenuDots } from "../../features/warehouseTransfer/SellingTransferActions";
import { useIsMobile } from "../../layouts/shell";
import { SellingTransferBlock } from "./components/SellingTransferBlock";
import { CompactActions } from "../../components/chrome/CompactActions";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { RootTeamBadge } from "../../components/entity/ActorName";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// The status tab as the URL carries it — only a tab this list offers is read back.
const STATUS_CODEC = oneOfCodec(TRANSFER_STATUS_TABS.map((item) => item.value));

// WarehouseTransferSellingPage — THE TEAM'S OWN TRANSFERS: stock it is moving between the warehouses that hold it
// (the-team-opens-the-sender-ships-the-receiver-accepts). It answers "where is my stock going, and has it got there":
//
//   - the ROUTE leads — from where to where, by warehouse NAME;
//   - the VALUE is the goods moved, filled by the system from A's batches (the-system-fills-a-transfers-prices), and
//     the shipping cost sits beside it, never inside (a-transfer-has-the-restocks-two-costs);
//   - units broken or missing at B are flagged on the row — the loss is the team's
//     (the-selling-team-bears-broken-missing-and-lost);
//   - each row's ⋯ (a block's ⋯ sheet on a phone) offers what the status allows — no button: the
//     next step is the warehouses' (#208; SellingTransferActions holds the matrix).
//
// EVERY FILTER IS SERVER-SIDE — the list is paginated, so a client-side filter would narrow one page and lie in the
// pager.
export function WarehouseTransferSellingPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // A PHONE GETS ITS OWN ARRANGEMENT (the-transfer-lists-read-as-blocks-on-a-phone) — below `md`, a JS breakpoint, never
  // CSS hiding: the title row with its ＋, the tabs on one sliding row, a block per transfer.
  const phone = useIsMobile();

  // THE FILTERS AND THE STATUS TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a
  // transfer, opens the same narrowed list. The page number stays on screen only.
  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [warehouseFilter, setWarehouseFilter] = useUrlState("warehouse", 0n, idCodec);

  const teamId = current?.teamId;
  const activeTab = transferTab(tab);

  const query = useWarehouseTransfers({
    teamId,
    status: activeTab.status,
    warehouseId: warehouseFilter,
    q: search,
    page,
    pageSize,
  });

  const transfers = query.data?.transfers ?? [];
  const actors = query.data?.actors;
  const teams = useTeamsByIds({ ids: transfers.flatMap((r) => [r.fromWarehouseId, r.toWarehouseId]) });
  const couriers = useShipmentChannelsByIds(transfers.map((r) => r.shipmentId));

  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";
  const filtered = search !== "" || warehouseFilter > 0n;

  // Any filter change restarts at page 1 — the page number belongs to the old question.
  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  const warehouseName = (id: bigint) =>
    teams.data?.[id.toString()]?.name || t("warehouseTransfer.warehouseRef", { id: id.toString() });

  function actorLabel(id: bigint): string {
    if (id === 0n) return "";
    const user = actors?.get(id.toString());

    return personName(user, t("warehouseTransfer.table.userRef", { id: id.toString() }));
  }

  // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint), on both shells, where the rows would be; the title keeps
  // the sentence the list said before, and its test id. Nothing matches — on any tab, All too: clear the filters (the
  // strip's Clear and the hint's are one function); an empty tab: which status has none; nothing yet: open one.
  function emptyHint() {
    const clear = () =>
      refilter(() => {
        setSearch("");
        setWarehouseFilter(0n);
      });

    if (filtered) {
      return (
        <EmptyHint
          icon={SearchX}
          title={t("warehouseTransfer.none")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" data-testid="transfers-empty-clear" onClick={clear}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="transfers-empty"
        />
      );
    }

    const wholeList = activeTab.status === WarehouseTransferStatus.UNSPECIFIED;

    return (
      <EmptyHint
        icon={ArrowLeftRight}
        title={
          wholeList
            ? t("warehouseTransfer.empty")
            : t("warehouseTransfer.emptyFiltered", { status: t(activeTab.labelKey).toLowerCase() })
        }
        description={wholeList ? t("warehouseTransfer.emptyHint") : undefined}
        action={
          wholeList && current && canWrite(current) ? (
            <Button
              colorPalette="brand"
              data-testid="open-create-transfer-empty"
              onClick={() => navigate(`${TRANSFER_PATH}/new`)}
            >
              <Icon as={Plus} boxSize="4" />
              {t("warehouseTransfer.newTransfer")}
            </Button>
          ) : undefined
        }
        testId="transfers-empty"
      />
    );
  }

  if (!current) {
    return (
      <Text color="fg.muted" data-testid="transfer-no-team">
        {t("warehouseTransfer.selectTeam")}
      </Text>
    );
  }

  return (
    <Stack gap="section">

      {phone ? (
        // ON A PHONE THE PAGE NAMES ITSELF (the-phone-shell-has-no-top-bar), and New Transfer is its ＋ on the title's
        // row (a-phone-header-action-is-an-icon; every-phone-title-is-20px — 8px gaps).
        <Flex align="center" gap="2" data-layout="phone">
          <Heading size="md" flex="1" minW="0">
            {t("nav.warehouseTransfer")}
          </Heading>
          {canWrite(current) && (
            <CompactActions
              menuLabel={t("warehouseTransfer.actions.menu")}
              actions={[
                {
                  id: "create",
                  label: t("warehouseTransfer.newTransfer"),
                  icon: Plus,
                  primary: true,
                  testId: "open-create-transfer",
                  onClick: () => navigate(`${TRANSFER_PATH}/new`),
                },
              ]}
            />
          )}
        </Flex>
      ) : canWrite(current) && (
        <Flex align="center" gap="card">
          <Spacer />
          <Button
            size="xs"
            colorPalette="brand"
            data-testid="open-create-transfer"
            onClick={() => navigate(`${TRANSFER_PATH}/new`)}
          >
            {t("warehouseTransfer.newTransfer")}
          </Button>
        </Flex>
      )}

      <FilterBar
        active={filtered}
        count={(search !== "" ? 1 : 0) + (warehouseFilter > 0n ? 1 : 0)}
        testId="transfer-filters"
        onClear={() =>
          refilter(() => {
            setSearch("");
            setWarehouseFilter(0n);
          })
        }
      >
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("warehouseTransfer.searchPlaceholder")}
          testId="transfer-search"
        />
        {/* Either end — "everything going to or leaving Gudang Cabang". */}
        <FilterField w="15rem" testId="transfer-warehouse-filter">
          <TeamSelect
            value={warehouseFilter > 0n ? warehouseFilter : undefined}
            teamType={TeamType.WAREHOUSE}
            placeholder={t("warehouseTransfer.warehouseAll")}
            onChange={(id) => refilter(() => setWarehouseFilter(id))}
          />
        </FilterField>
      </FilterBar>

      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value))}>
        {/* On a phone the row slides sideways, a tab never shrinks and no bar is drawn under it
            (the-transfer-lists-read-as-blocks-on-a-phone, nothing-runs-past-a-phones-edge) — Team Balance's row. */}
        {/* overflowY hidden on both: an `auto` x makes y `auto` too, and the selected tab's line then draws a stray
            vertical scrollbar at the row's end on a desktop. */}
        <Tabs.List
          overflowX="auto"
          overflowY="hidden"
          {...(phone ? { flexWrap: "nowrap", css: { scrollbarWidth: "none" } } : {})}
        >
          {TRANSFER_STATUS_TABS.map((item) => (
            <Tabs.Trigger
              key={item.value}
              value={item.value}
              flexShrink={phone ? 0 : undefined}
              data-testid={`transfer-tab-${item.value}`}
            >
              {t(item.labelKey)}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value={tab}>
          <RefreshOverlay busy={refreshing}>
            <Stack gap="section">
              {error && (
                <Text color="error.fg" data-testid="transfers-error">
                  {error}
                </Text>
              )}

              {loading ? (
                <Spinner colorPalette="brand" />
              ) : transfers.length === 0 ? (
                !error && emptyHint()
              ) : phone ? (
                // A PHONE READS EACH TRANSFER AS A BLOCK (a-phone-reads-each-line-as-a-block).
                <Stack gap="3" data-testid="transfers-table" data-layout="phone">
                  {transfers.map((transfer) => (
                    <SellingTransferBlock
                      key={transfer.id.toString()}
                      transfer={transfer}
                      teamId={current.teamId}
                      warehouseName={warehouseName}
                      createdBy={actorLabel(transfer.createdByUserId)}
                      courier={couriers.data?.get(transfer.shipmentId.toString())}
                      onOpen={() => navigate(`${TRANSFER_PATH}/${transfer.id}`)}
                    />
                  ))}
                </Stack>
              ) : (
                <Box overflowX="auto">
                  <Table.Root size="sm" data-testid="transfers-table">
                    <Table.Header>
                      <Table.Row>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.transfer")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.route")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.status")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.products")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.shipping")}</Table.ColumnHeader>
                        <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.value")}</Table.ColumnHeader>
                        <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.actions")}</Table.ColumnHeader>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {transfers.map((transfer) => {
                        const problems = problemUnits(transfer);
                        const createdBy = actorLabel(transfer.createdByUserId);

                        const row = (
                            <Table.Row
                              data-testid={`transfer-row-${transfer.id}`}
                              cursor="pointer"
                              onClick={() => navigate(`${TRANSFER_PATH}/${transfer.id}`)}
                            >
                              <Table.Cell>
                                <Stack gap="0">
                                  <Span fontWeight="medium">#{transfer.id.toString()}</Span>
                                  <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(transfer.createdAtUnix)}>
                                    {formatUnixDateTimeShort(transfer.createdAtUnix)}
                                  </Span>
                                  {/* Who opened it — with the "by Root team" badge when Root opened it from outside the
                                      team (an-override-shows-a-platform-badge). */}
                                  {createdBy && (
                                    <Span
                                      fontSize="xs"
                                      color="fg.muted"
                                      whiteSpace={transfer.createdByIsOverride ? "nowrap" : undefined}
                                      data-testid={`transfer-created-by-${transfer.id}`}
                                    >
                                      {t("warehouseTransfer.table.by", { name: createdBy })}
                                      {transfer.createdByIsOverride && <RootTeamBadge size="xs" ms="1.5" />}
                                    </Span>
                                  )}
                                </Stack>
                              </Table.Cell>
                              <Table.Cell data-testid={`transfer-route-${transfer.id}`}>
                                <HStack gap="1.5" whiteSpace="nowrap">
                                  <Span>{warehouseName(transfer.fromWarehouseId)}</Span>
                                  <Icon as={ArrowRight} boxSize="3" color="fg.muted" />
                                  <Span>{warehouseName(transfer.toWarehouseId)}</Span>
                                </HStack>
                              </Table.Cell>
                              <Table.Cell>
                                <Stack gap="1" align="start">
                                  <WarehouseTransferStatusBadge status={transfer.status} />
                                  {problems > 0n && (
                                    <Span fontSize="xs" color="warning.fg" data-testid={`transfer-problems-${transfer.id}`}>
                                      {t("warehouseTransfer.table.problemUnits", { count: Number(problems) })}
                                    </Span>
                                  )}
                                </Stack>
                              </Table.Cell>
                              <Table.Cell>
                                <TransferItemsCell items={transfer.items} transferId={transfer.id} />
                              </Table.Cell>
                              <Table.Cell>
                                <Stack gap="0">
                                  <ShipmentChannelBadge
                                    channelId={transfer.shipmentId}
                                    channel={couriers.data?.get(transfer.shipmentId.toString())}
                                  />
                                  <Span fontSize="xs" color="fg.muted" data-testid={`transfer-cost-${transfer.id}`}>
                                    {transfer.shipmentCost > 0
                                      ? formatRupiahNumber(transfer.shipmentCost)
                                      : t("warehouseTransfer.table.noCost")}
                                  </Span>
                                </Stack>
                              </Table.Cell>
                              <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`transfer-value-${transfer.id}`}>
                                {formatRupiahNumber(transfer.total)}
                              </Table.Cell>
                              <Table.Cell textAlign="end">
                                <SellingTransferRowMenuDots transfer={transfer} />
                              </Table.Cell>
                            </Table.Row>
                        );

                        // No team yet: nothing to offer, the row as it is.
                        if (teamId === undefined) return <Fragment key={transfer.id.toString()}>{row}</Fragment>;

                        return (
                          <SellingTransferRowMenu key={transfer.id.toString()} transfer={transfer} teamId={teamId}>
                            {row}
                          </SellingTransferRowMenu>
                        );
                      })}
                    </Table.Body>
                  </Table.Root>
                </Box>
              )}

              {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen — on a phone centred with no page
                  size, which GrowingPager does itself (every-list-pages-with-the-growing-pager,
                  a-phone-pager-is-centred-without-a-page-size, the-pager-is-always-on-screen). */}
              {!loading && (
                <GrowingPager
                  page={page}
                  onPageChange={setPage}
                  hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
                  resetKey={[tab, search, warehouseFilter, pageSize].join("|")}
                  pageSize={pageSize}
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  onPageSizeChange={(n) => {
                    setPageSize(n);
                    setPage(1);
                  }}
                  testId="transfer-pager"
                />
              )}
            </Stack>
          </RefreshOverlay>
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
