import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Button, Collapsible, Flex, HStack, Heading, Icon, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { Info, PackageOpen, Plus, Pointer, SearchX, Shapes, Tags, Warehouse } from "lucide-react";

import { rpcError } from "../../api/clients";
import { personName } from "../../lib/users";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useActors } from "../../features/users/queries";
import type { CustomShipmentKind } from "../../features/customShipment/customShipments";
import {
  CUSTOM_SHIPMENTS_PATH,
  STATUS_TABS,
  STATUS_TAB_ICON,
  customShipmentPath,
  statusTab,
} from "../../features/customShipment/customShipments";
import { useCustomShipments } from "../../features/customShipment/queries";
import { CustomShipmentKindBadge } from "../../features/customShipment/CustomShipmentBadges";
import { InboundKindBadge } from "../../features/restockResolution/InboundRows";
import { inboundParcelPath } from "../../features/restockResolution/resolutions";
import { CustomShipmentTagFilter } from "../../features/customShipment/tags/CustomShipmentTagFilter";
import { NO_TAGS, TAGS_CODEC } from "../../features/customShipment/tags/customShipmentTags";
import { NO_CUSTOM_SHIPMENT_TAGS, useCustomShipmentTagCatalogue } from "../../features/customShipment/tags/tagQueries";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { useIsMobile } from "../../layouts/shell";
import { CompactActions } from "../../components/chrome/CompactActions";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { SectionNav } from "../../components/chrome/SectionNav";
import { StatsToggle } from "../../components/chrome/StatsToggle";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import type { AppliedFilter } from "../../components/chrome/FilterBar";
import { ChoiceFilter } from "../../components/pickers/ChoiceFilter";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { fromHere } from "../../lib/cameFrom";
import { idCodec, oneOfCodec, optionalCodec, textCodec, useUrlState } from "../../lib/urlState";
import { InboundParcelEntry } from "./components/InboundParcelEntry";
import { OutboundParcel } from "./components/OutboundParcel";
import { ParcelSummary } from "./components/ParcelSummary";
import { CUSTOM_SHIPMENT_SELLING_PENDING as PENDING } from "./pending";
import { parcelSummaryOf } from "./summary";

const STATUS_CODEC = oneOfCodec(STATUS_TABS.map((tab) => tab.value));
// "reshipping" (#101) — the supplier's reshipping, the inbound kind: the seller's third pick (the warehouse's queue holds
// only what it ships, so its strip offers two).
type KindPick = "sample" | "reship" | "reshipping";
const KIND_CODEC = optionalCodec(oneOfCodec<KindPick>(["sample", "reship", "reshipping"]));
const KIND_OF: Record<"sample" | "reship", CustomShipmentKind> = { sample: "SAMPLE", reship: "RESTOCK_RESHIP" };
const KIND_LABEL: Record<KindPick, string> = {
  sample: "customShipment.kind.sample",
  reship: "customShipment.kind.reship",
  reshipping: "restockResolution.inbound.kind",
};
const PAGE_SIZE_OPTIONS = [10, 20, 50];

// KIRIM PAKET — THE SELLING TEAM'S OWN PARCELS (the-selling-team-asks-the-warehouse-ships), in the shape of its two other
// lists of goods on the move, the restocks' and the transfers':
//
//   Kirim Paket                                                                                          [+ Paket Baru]
//   Paket di luar pesanan yang diminta tim ini: …
//   [⌕ Cari …                               ] [⌂ Semua gudang ⌄] [◇ Semua jenis ⌄] [🏷 Semua tag ⌄] [↺ Reset]
//   Semua · Diminta · Diambil · Diserahkan · Dibatalkan                                                  [▥ Statistik ⌄]
//   #801  Gudang Pusat  [JNE]  Rina Kusuma  3 produk · 5 pcs  195.000  Rp -  [Sampel]  [Diminta]  [Fragile]  10 Nov 08:47  ⋯
//
// TWO WAYS IN ONE LIST (#101): the parcels the warehouse sends for the team, and a supplier's reshipping coming in for a
// problem restock. The KIND says which way each goes — ./components/ParcelEntry draws both. The inbound ones sit under
// Semua: their steps are a restock box's, not the outbound tabs'.
//
// A ROW'S ACTS ARE ITS ⋯ (a phone card HELD): none is the team's next step — picking and the handover are the warehouse's.
//
// EVERY FILTER IS THE SERVER'S, and lives in the URL (a-lists-filters-live-in-the-url).
export function CustomShipmentSellingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { current } = useTeam();
  const phone = useIsMobile();
  const isSelling = current?.teamType === TeamType.SELLING;
  // Only a selling team asks — another team type draws the one line below and reads nothing.
  const teamId = isSelling ? current?.teamId : undefined;

  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [kind, setKind] = useUrlState("kind", undefined, KIND_CODEC);
  const [warehouseFilter, setWarehouseFilter] = useUrlState("warehouse", 0n, idCodec);
  // Several tags of the parcels' one list, a parcel shown when it carries ANY of them.
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // The Statistik panel — shut on every visit, page state only.
  const [statsOpen, setStatsOpen] = useState(false);

  const active = statusTab(tab);
  const query = useCustomShipments({
    teamId,
    status: active.status,
    kind: kind && kind !== "reshipping" ? KIND_OF[kind] : undefined,
    inboundKind: kind === "reshipping",
    // Settled by the search box itself (SettledSearch, #501): a word is one read, and a key draws the box alone.
    q: search,
    warehouseId: warehouseFilter,
    tagIds,
    page,
    pageSize,
  });
  const rows = query.data?.shipments ?? [];
  const inbound = query.data?.inbound ?? [];
  // Counted from the rows on THIS page; a count over the whole filter waits for a read of its own (./pending.ts).
  const stat = useMemo(() => (query.data ? parcelSummaryOf(query.data.shipments, query.data.inbound) : undefined), [query.data]);
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";
  const both = [...rows, ...inbound];
  const teams = useTeamsByIds({ ids: [...both.map((s) => s.warehouseId), warehouseFilter] });
  const couriers = useShipmentChannelsByIds(both.map((s) => s.shipmentChannelId));
  const actors = useActors(both.map((s) => s.createdByUserId));
  const tagCatalogue = useCustomShipmentTagCatalogue(teamId).data ?? NO_CUSTOM_SHIPMENT_TAGS;

  const filterCount =
    (search !== "" ? 1 : 0) + (kind !== undefined ? 1 : 0) + (warehouseFilter > 0n ? 1 : 0) + (tagIds.length > 0 ? 1 : 0);
  const writable = canWrite(current);

  // Any filter change restarts at page 1 — the page number belongs to the old question.
  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }
  const clear = () =>
    refilter(() => {
      setSearch("");
      setKind(undefined);
      setWarehouseFilter(0n);
      setTagIds(NO_TAGS);
    });

  if (!current || !isSelling) {
    return (
      <Text color="fg.muted" data-testid="custom-shipment-wrong-team">
        {t("customShipment.sellingOnly")}
      </Text>
    );
  }

  const warehouseName = (id: bigint) => teams.data?.[id.toString()]?.name || t("customShipment.teamRef", { id: id.toString() });
  const createdBy = (id: bigint) =>
    id === 0n ? "" : personName(actors.data?.get(id.toString()), t("customShipment.userRef", { id: id.toString() }));
  const openNew = () => navigate(`${CUSTOM_SHIPMENTS_PATH}/new`);
  const open = (path: string) => navigate(path, { state: fromHere(location) });

  // The sheet's filters that narrow the list, named under a phone's search — each with its own ×.
  const applied: AppliedFilter[] = [
    ...(warehouseFilter > 0n
      ? [
          {
            id: "warehouse",
            group: t("customShipment.table.warehouse"),
            label: warehouseName(warehouseFilter),
            onRemove: () => refilter(() => setWarehouseFilter(0n)),
          },
        ]
      : []),
    ...(kind !== undefined
      ? [
          {
            id: "kind",
            group: t("customShipment.table.kind"),
            label: t(KIND_LABEL[kind]),
            onRemove: () => refilter(() => setKind(undefined)),
          },
        ]
      : []),
    ...tagIds.map((id) => ({
      id: `tag-${id}`,
      group: t("customShipment.tags.column"),
      label: tagCatalogue.find((tag) => tag.id === id)?.name ?? `#${id}`,
      onRemove: () => refilter(() => setTagIds(tagIds.filter((other) => other !== id))),
    })),
  ];

  function emptyHint() {
    if (filterCount > 0) {
      return (
        <EmptyHint
          icon={SearchX}
          title={t("customShipment.none")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" data-testid="custom-shipments-empty-clear" onClick={clear}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="custom-shipments-empty"
        />
      );
    }

    const whole = active.status === undefined;

    return (
      <EmptyHint
        icon={PackageOpen}
        title={whole ? t("customShipment.empty") : t("customShipment.emptyTab", { status: t(active.labelKey).toLowerCase() })}
        description={whole ? t("customShipment.emptyHint") : undefined}
        action={
          whole && writable ? (
            <Button colorPalette="brand" data-testid="open-create-custom-shipment-empty" onClick={openNew}>
              <Icon as={Plus} boxSize="4" />
              {t("customShipment.new")}
            </Button>
          ) : undefined
        }
        testId="custom-shipments-empty"
      />
    );
  }

  const entries = () => (
    <>
      {inbound.map((parcel) => (
        <InboundParcelEntry
          key={`in-${parcel.id}`}
          parcel={parcel}
          phone={phone}
          warehouseName={warehouseName(parcel.warehouseId)}
          warehouse={teams.data?.[parcel.warehouseId.toString()]}
          createdBy={createdBy(parcel.createdByUserId)}
          courier={couriers.data?.get(parcel.shipmentChannelId.toString())}
          term={search}
          onOpen={() => open(inboundParcelPath(parcel.id))}
        />
      ))}
      {rows.map((shipment) => (
        <OutboundParcel
          key={shipment.id.toString()}
          shipment={shipment}
          phone={phone}
          warehouseName={warehouseName(shipment.warehouseId)}
          warehouse={teams.data?.[shipment.warehouseId.toString()]}
          createdBy={createdBy(shipment.createdByUserId)}
          courier={couriers.data?.get(shipment.shipmentChannelId.toString())}
          term={search}
          onOpen={() => open(customShipmentPath(shipment.id))}
        />
      ))}
    </>
  );

  const list = () => {
    if (both.length === 0) return error ? null : emptyHint();

    if (phone) {
      return (
        <Stack gap="3" data-testid="custom-shipments-table" data-layout="phone">
          {writable && (
            <HStack gap="1.5" color="fg.muted" data-testid="custom-shipments-hold-hint">
              <Icon as={Pointer} boxSize="3.5" flexShrink={0} />
              <Text fontSize="xs">{t("customShipment.sellingHoldHint")}</Text>
            </HStack>
          )}
          {entries()}
        </Stack>
      );
    }

    return (
      // Twelve columns do not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="custom-shipments-table">
          <Table.Header>
            <Table.Row>
              {/* The number leads; its heading is only spoken (the-id-column-has-no-heading). */}
              <Table.ColumnHeader aria-label={t("customShipment.table.parcel")} />
              <Table.ColumnHeader>{t("customShipment.table.warehouse")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("customShipment.table.shipping")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("customShipment.table.recipient")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("customShipment.table.products")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("customShipment.table.value")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("customShipment.table.freight")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("customShipment.table.kind")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("customShipment.table.status")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("customShipment.tags.column")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("customShipment.table.created")}</Table.ColumnHeader>
              {writable && <Table.ColumnHeader textAlign="end">{t("customShipment.table.actions")}</Table.ColumnHeader>}
            </Table.Row>
          </Table.Header>
          <Table.Body>{entries()}</Table.Body>
        </Table.Root>
      </Box>
    );
  };

  // At the end of the tab row on a desktop, an icon beside Filter on a phone (a-statistics-button-ends-the-tab-row).
  const statsToggle = (
    <StatsToggle
      open={statsOpen}
      onToggle={() => setStatsOpen((isOpen) => !isOpen)}
      label={t("customShipment.summary.statistics")}
      compact={phone}
      testId="custom-shipment-summary-toggle"
    />
  );

  return (
    <Stack gap="section" animationStyle="enter" data-testid="custom-shipments-selling">
      <Flex align="flex-start" gap="card" data-layout={phone ? "phone" : undefined}>
        {/* THE PAGE NAMES ITSELF, on both shells (the-desktop-shell-has-no-top-bar), and under it what the list is. */}
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("customShipment.title")}</Heading>
          <Text fontSize="sm" color="fg.muted" truncate={phone} data-testid="custom-shipment-subtitle">
            {t(phone ? "customShipment.sellingSubtitleShort" : "customShipment.sellingSubtitle")}
          </Text>
        </Stack>
        {!writable ? null : phone ? (
          <CompactActions
            menuLabel={t("customShipment.actions.menu")}
            actions={[
              { id: "create", label: t("customShipment.new"), icon: Plus, primary: true, testId: "open-create-custom-shipment", onClick: openNew },
            ]}
          />
        ) : (
          <Button colorPalette="brand" data-testid="open-create-custom-shipment" onClick={openNew}>
            <Icon as={Plus} boxSize="4" />
            {t("customShipment.new")}
          </Button>
        )}
      </Flex>

      {/* What is done the long way — the statistics, counted from the page (./pending.ts). */}
      <NotImplementedSummary list={PENDING} />

      <FilterBar
        active={filterCount > 0}
        count={filterCount}
        testId="custom-shipment-filters"
        onClear={clear}
        reset
        applied={phone ? applied : undefined}
        actions={phone ? statsToggle : undefined}
      >
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("customShipment.searchPlaceholder")}
          testId="custom-shipment-search"
          fill
        />
        <FilterField w="15rem" testId="custom-shipment-warehouse-filter">
          <TeamSelect
            icon={Warehouse}
            showType={false}
            value={warehouseFilter > 0n ? warehouseFilter : undefined}
            teamType={TeamType.WAREHOUSE}
            placeholder={t("customShipment.warehouseAll")}
            onChange={(id) => refilter(() => setWarehouseFilter(id))}
          />
        </FilterField>
        <FilterField w="16rem" testId="custom-shipment-kind-filter">
          <ChoiceFilter
            icon={Shapes}
            value={kind}
            onChange={(value) => refilter(() => setKind(value))}
            options={[
              { value: "sample", label: t(KIND_LABEL.sample), node: <CustomShipmentKindBadge kind="SAMPLE" /> },
              { value: "reship", label: t(KIND_LABEL.reship), node: <CustomShipmentKindBadge kind="RESTOCK_RESHIP" /> },
              { value: "reshipping", label: t(KIND_LABEL.reshipping), node: <InboundKindBadge /> },
            ]}
            placeholder={t("customShipment.kindAll")}
            testId="custom-shipment-kind"
          />
        </FilterField>
        <FilterField w="15rem" testId="custom-shipment-tag-filter">
          <CustomShipmentTagFilter icon={Tags} tags={tagCatalogue} value={tagIds} onChange={(ids) => refilter(() => setTagIds(ids))} />
        </FilterField>
      </FilterBar>

      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value as typeof tab))}>
        {/* On a phone the statuses are pills, as many rows as they need — the restock and transfer lists'. */}
        {phone ? (
          <SectionNav
            compact
            wrap
            select
            sections={STATUS_TABS.map((item) => ({ key: item.value, label: t(item.labelKey), icon: STATUS_TAB_ICON[item.value] }))}
            ariaLabel={t("customShipment.statusNav")}
            active={tab}
            onSelect={(value) => refilter(() => setTab(value))}
            testIdOf={(value) => `custom-shipment-tab-${value}`}
          />
        ) : (
          <Flex align="stretch" gap="2" borderBottomWidth="1px" borderColor="border">
            <Tabs.List flex="1" minW="0" borderBottomWidth="0" flexWrap="nowrap" overflowX="auto" overflowY="hidden">
              {STATUS_TABS.map((item) => (
                <Tabs.Trigger key={item.value} value={item.value} flexShrink={0} data-testid={`custom-shipment-tab-${item.value}`}>
                  {t(item.labelKey)}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <Flex align="center" flexShrink={0}>
              {statsToggle}
            </Flex>
          </Flex>
        )}

        {/* THE STATISTICS, UNDER THE TABS AND SHUT — the tab above decides which strip. */}
        <Collapsible.Root open={statsOpen} lazyMount unmountOnExit>
          <Collapsible.Content>
            <Stack gap="1.5" pt="card" data-testid="custom-shipment-summary-panel">
              <ParcelSummary tab={tab} data={stat} pending={loading} refreshing={refreshing} error={error} />
              <Flex align="center" gap="1.5" color="fg.muted" data-testid="custom-shipment-summary-caption">
                <Icon as={Info} boxSize="3.5" flexShrink={0} />
                <Text fontSize="xs">{t("customShipment.summary.caption")}</Text>
                <NotImplemented list={PENDING} id="sellingStat" />
              </Flex>
            </Stack>
          </Collapsible.Content>
        </Collapsible.Root>

        <Tabs.Content value={tab}>
          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="custom-shipments-error">
                {error}
              </Text>
            )}

            {loading ? (
              <ListSkeleton testId="custom-shipments-loading" />
            ) : (
              <Box animationStyle="swap">
                <RefreshOverlay busy={refreshing}>{list()}</RefreshOverlay>
              </Box>
            )}

            <GrowingPager
              page={page}
              onPageChange={setPage}
              hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
              resetKey={[tab, search, kind, warehouseFilter, tagIds.join(","), pageSize].join("|")}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              testId="custom-shipment-pager"
            />
          </Stack>
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
