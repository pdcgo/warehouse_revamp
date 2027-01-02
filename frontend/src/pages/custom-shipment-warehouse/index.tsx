import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Box, Button, Checkbox, Flex, Heading, Icon, Span, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { Boxes, ClipboardList, PackageCheck, PackageOpen, SearchX, Shapes, Tags, Truck, Users } from "lucide-react";

import { rpcError } from "../../api/clients";
import { personName } from "../../lib/users";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useActors } from "../../features/users/queries";
import { BULK_PICK_MAX } from "../../features/picking/bulkPick";
import type { CustomShipment, CustomShipmentKind } from "../../features/customShipment/customShipments";
import { STATUS_TABS, STATUS_TAB_ICON, customShipmentPath, statusTab } from "../../features/customShipment/customShipments";
import { customShipmentPickPath, toPick } from "../../features/customShipment/customShipmentPick";
import { useCustomShipments } from "../../features/customShipment/queries";
import { CustomShipmentKindBadge, CustomShipmentStatusBadge, payerKey } from "../../features/customShipment/CustomShipmentBadges";
import { CustomShipmentItemsCell } from "../../features/customShipment/CustomShipmentItemsCell";
import { StatusWithGoodsMissing } from "../../features/customShipment/GoodsMissing";
import { HandoverDialog } from "../../features/customShipment/HandoverDialog";
import { useCustomShipmentRowMenu } from "../../features/customShipment/rowMenu";
import { CustomShipmentIdentityCard } from "../../features/customShipment/CustomShipmentIdentityCard";
import { CustomShipmentTagCell } from "../../features/customShipment/tags/CustomShipmentTagCell";
import { CustomShipmentTagFilter } from "../../features/customShipment/tags/CustomShipmentTagFilter";
import { NO_TAGS, TAGS_CODEC } from "../../features/customShipment/tags/customShipmentTags";
import { NO_CUSTOM_SHIPMENT_TAGS, useCustomShipmentTagCatalogue } from "../../features/customShipment/tags/tagQueries";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { FILLS_PHONE, useIsMobile } from "../../layouts/shell";
import { BulkBar } from "../../components/chrome/BulkBar";
import { CopyText } from "../../components/chrome/CopyText";
import { PickAllLine } from "../../components/chrome/PickAllLine";
import { RowMenu, RowMenuDots } from "../../components/chrome/RowMenu";
import { RowStepButton } from "../../components/chrome/RowStepButton";
import { SearchMark } from "../../components/chrome/SearchMark";
import { SectionNav } from "../../components/chrome/SectionNav";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ChoiceFilter } from "../../components/pickers/ChoiceFilter";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { fromHere } from "../../lib/cameFrom";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { ParcelPhoneBlock } from "./components/ParcelPhoneBlock";
import { CUSTOM_SHIPMENT_WAREHOUSE_PENDING as PENDING } from "./pending";
import { formatRupiahNumber } from "../../lib/money";
import { ROW_OPENS } from "../../lib/motion";
import { isRecordNumber } from "../../lib/searchHit";
import { idCodec, oneOfCodec, optionalCodec, textCodec, useUrlState } from "../../lib/urlState";

const STATUS_CODEC = oneOfCodec(STATUS_TABS.map((tab) => tab.value));
const KIND_CODEC = optionalCodec(oneOfCodec<"sample" | "reship">(["sample", "reship"]));
const KIND_OF: Record<"sample" | "reship", CustomShipmentKind> = { sample: "SAMPLE", reship: "RESTOCK_RESHIP" };
const PAGE_SIZE_OPTIONS = [10, 20, 50];

// THE WAREHOUSE'S PARCELS TO SHIP — the queue it picks, packs and hands over from, in the warehouse's transfer list's
// shape: the strip, the status tabs, the bulk card, then the rows.
//
//   SEVERAL AT ONCE   the parcels just asked for are ticked (held, on a phone), then *Ambil* opens ONE pick list for all
//                     of them (pages/custom-shipment-pick). A monitor ticks none.
//   A ROW'S STEP      Diminta → Ambil (its own pick list) · Diambil → Serah Kurir (the handover dialog)
//   A ROW'S MENU      Ubah Tag, from its ⋯
//
// It reads no seller money (a-warehouse-sees-no-seller-money) and of a *Kami bayar* ongkir only that it is the team's.
// Every filter is the server's and lives in the URL.
export function CustomShipmentWarehousePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { current } = useTeam();
  const phone = useIsMobile();
  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;

  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [kind, setKind] = useUrlState("kind", undefined, KIND_CODEC);
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);
  // The team a parcel comes from. The list read takes no such filter yet, so the pick narrows nothing (pending.ts).
  const [from, setFrom] = useUrlState("from", 0n, idCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // Ticked for one pick list, in the order they were ticked.
  const [ticked, setTicked] = useState<string[]>([]);
  const [handing, setHanding] = useState<CustomShipment | null>(null);

  const active = statusTab(tab);
  // Settled by the search box itself (SettledSearch, #500): a word is one read, and a key draws the box alone, never
  // this page.
  const q = search;
  const query = useCustomShipments({
    teamId: isWarehouse ? current?.teamId : undefined,
    status: active.status,
    kind: kind ? KIND_OF[kind] : undefined,
    q,
    warehouseId: 0n,
    tagIds,
    page,
    pageSize,
  });
  const rows = query.data?.shipments ?? [];
  // WHAT IS STILL OWED — the two statuses that are not final, counted whatever the filters say.
  const warehouseTeam = isWarehouse ? current?.teamId : undefined;
  const toPickCount = useCustomShipments({ teamId: warehouseTeam, status: "REQUESTED", q: "", warehouseId: 0n, page: 1, pageSize: 1 });
  const toHandCount = useCustomShipments({ teamId: warehouseTeam, status: "PICKED", q: "", warehouseId: 0n, page: 1, pageSize: 1 });
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";
  const teams = useTeamsByIds({ ids: rows.map((s) => s.teamId) });
  const couriers = useShipmentChannelsByIds(rows.map((s) => s.shipmentChannelId));
  const actors = useActors(rows.map((s) => s.createdByUserId));
  const tagCatalogue = useCustomShipmentTagCatalogue(isWarehouse ? current?.teamId : undefined).data ?? NO_CUSTOM_SHIPMENT_TAGS;

  const filtered = search !== "" || kind !== undefined || tagIds.length > 0 || from > 0n;
  const writable = canWrite(current);

  // THE TICKS — only a parcel just asked for; one that has moved on since is no longer ticked.
  const pickableOnPage = writable ? rows.filter((s) => toPick(s.status)).map((s) => s.id.toString()) : [];
  const picked = ticked.filter((id) => pickableOnPage.includes(id) || !rows.some((s) => s.id.toString() === id));
  const full = picked.length >= BULK_PICK_MAX;
  const allOnPage = pickableOnPage.length > 0 && pickableOnPage.every((id) => picked.includes(id));
  const someOnPage = pickableOnPage.some((id) => picked.includes(id));

  function togglePick(id: string) {
    if (picked.includes(id)) setTicked(picked.filter((other) => other !== id));
    else if (full) toaster.create({ type: "info", title: t("customShipment.bulk.full", { max: BULK_PICK_MAX }) });
    else setTicked([...picked, id]);
  }
  const togglePage = () =>
    setTicked(
      allOnPage || full
        ? picked.filter((id) => !pickableOnPage.includes(id))
        : [...picked, ...pickableOnPage.filter((id) => !picked.includes(id))].slice(0, BULK_PICK_MAX),
    );

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }
  const clear = () =>
    refilter(() => {
      setSearch("");
      setKind(undefined);
      setTagIds(NO_TAGS);
      setFrom(0n);
    });

  if (!current || !isWarehouse) {
    return (
      <Text color="fg.muted" data-testid="custom-shipment-wrong-team">
        {t("customShipment.warehouseOnly")}
      </Text>
    );
  }

  const ownerOf = (id: bigint) => teams.data?.[id.toString()]?.name || t("customShipment.teamRef", { id: id.toString() });
  const createdBy = (id: bigint) =>
    id === 0n ? "" : personName(actors.data?.get(id.toString()), t("customShipment.userRef", { id: id.toString() }));
  const open = (s: CustomShipment) => navigate(customShipmentPath(s.id), { state: fromHere(location) });
  const openPick = (ids: readonly (bigint | string)[]) => navigate(customShipmentPickPath(ids), { state: fromHere(location) });

  function emptyHint() {
    if (filtered) {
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

    return (
      <EmptyHint
        icon={PackageOpen}
        title={
          active.status === undefined
            ? t("customShipment.emptyWarehouse")
            : t("customShipment.emptyTab", { status: t(active.labelKey).toLowerCase() })
        }
        testId="custom-shipments-empty"
      />
    );
  }

  // SEVERAL AT ONCE — above the list on a desktop, an instruction until a tick (a-lists-ticked-rows-act-from-the-bulk-card);
  // on a phone at the foot of the screen, from the first pick on.
  const bulkBar = writable && (
    <BulkBar
      count={picked.length}
      of={t("warehouseTransfer.bulk.ofMax", { max: BULK_PICK_MAX })}
      title={t("customShipment.bulk.title")}
      hint={t("customShipment.bulk.hint")}
      onClear={() => setTicked([])}
      testId="custom-shipment-bulk"
    >
      <Button colorPalette="brand" data-testid="custom-shipment-bulk-pick" onClick={() => openPick(picked)}>
        <Icon as={ClipboardList} boxSize="4" />
        {t("customShipment.actions.pick")}
      </Button>
    </BulkBar>
  );

  return (
    <Stack {...(phone ? { ...FILLS_PHONE, flex: "1" } : {})} gap="section" data-testid="custom-shipments-warehouse">
      {/* THE PAGE NAMES ITSELF, on both shells (the-desktop-shell-has-no-top-bar). */}
      <Stack gap="0" data-layout={phone ? "phone" : undefined}>
        <Heading size="md">{t("customShipment.titleWarehouse")}</Heading>
        {/* ON A PHONE ONE LINE — a shorter sentence, not the long one cut (owner, 2026-12-21, a-phone-subtitle-is-one-short-line). */}
        <Text fontSize="sm" color="fg.muted" truncate={phone}>
          {t(phone ? "customShipment.subtitleWarehouseShort" : "customShipment.subtitleWarehouse")}
        </Text>
      </Stack>

      <NotImplementedSummary list={PENDING} />

      <SummaryStrip testId="custom-shipment-summary">
        <SummaryCard
          emphasis
          large
          small={phone}
          // On a phone it stands at the left over two rows, its words larger, as the warehouse's restocks.
          tall={phone ? "left" : undefined}
          icon={Boxes}
          label={t("customShipment.stat.toProcess")}
          mark={<NotImplemented list={PENDING} id="stats" />}
          value={((toPickCount.data?.totalItems ?? 0) + (toHandCount.data?.totalItems ?? 0)).toString()}
          unit={t("customShipment.stat.unit")}
          note={t("customShipment.stat.toProcessNote")}
          testId="custom-shipment-stat-to-process"
        />
        <SummaryCard
          large
          small={phone}
          icon={ClipboardList}
          label={t("customShipment.stat.toPick")}
          value={(toPickCount.data?.totalItems ?? 0).toString()}
          unit={t("customShipment.stat.unit")}
          note={t("customShipment.stat.toPickNote")}
          testId="custom-shipment-stat-to-pick"
        />
        <SummaryCard
          large
          small={phone}
          icon={PackageCheck}
          label={t("customShipment.stat.toHandOver")}
          value={(toHandCount.data?.totalItems ?? 0).toString()}
          unit={t("customShipment.stat.unit")}
          note={t("customShipment.stat.toHandOverNote")}
          testId="custom-shipment-stat-to-hand-over"
        />
      </SummaryStrip>

      <FilterBar
        active={filtered}
        count={(search !== "" ? 1 : 0) + (kind !== undefined ? 1 : 0) + (tagIds.length > 0 ? 1 : 0) + (from > 0n ? 1 : 0)}
        testId="custom-shipment-filters"
        onClear={clear}
        reset
      >
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("customShipment.searchPlaceholder")}
          testId="custom-shipment-search"
          fill
        />
        <FilterField w="17rem" testId="custom-shipment-from-filter">
          <Flex align="center" gap="1.5" w="full">
            <Box flex="1" minW="0">
              <TeamSelect
                icon={Users}
                value={from > 0n ? from : undefined}
                teamType={TeamType.SELLING}
                showType={false}
                optionCode
                placeholder={t("customShipment.fromAll")}
                onChange={(id) => refilter(() => setFrom(id))}
              />
            </Box>
            <NotImplemented list={PENDING} id="teamFilter" />
          </Flex>
        </FilterField>
        <FilterField w="13rem" testId="custom-shipment-kind-filter">
          <ChoiceFilter
            icon={Shapes}
            value={kind}
            onChange={(value) => refilter(() => setKind(value))}
            options={[
              { value: "sample", label: t("customShipment.kind.sample"), node: <CustomShipmentKindBadge kind="SAMPLE" /> },
              { value: "reship", label: t("customShipment.kind.reship"), node: <CustomShipmentKindBadge kind="RESTOCK_RESHIP" /> },
            ]}
            placeholder={t("customShipment.kindAll")}
            testId="custom-shipment-kind"
          />
        </FilterField>
        <FilterField w="15rem" testId="custom-shipment-tag-filter">
          <CustomShipmentTagFilter icon={Tags} tags={tagCatalogue} value={tagIds} onChange={(ids) => refilter(() => setTagIds(ids))} />
        </FilterField>
      </FilterBar>

      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value as typeof tab))} lazyMount unmountOnExit>
        {/* On a phone the statuses are pills, as many rows as they need — the selling team's list's. */}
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
          <Tabs.List overflowX="auto" overflowY="hidden">
            {STATUS_TABS.map((item) => (
              <Tabs.Trigger key={item.value} value={item.value} data-testid={`custom-shipment-tab-${item.value}`}>
                {t(item.labelKey)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        )}

        <Tabs.Content value={tab}>
          <RefreshOverlay busy={refreshing}>
            <Stack gap="section">
              {error && (
                <Text color="error.fg" data-testid="custom-shipments-error">
                  {error}
                </Text>
              )}

              {!phone && bulkBar}

              {loading ? (
                <ListSkeleton testId="custom-shipments-loading" />
              ) : rows.length === 0 ? (
                !error && emptyHint()
              ) : phone ? (
                <Stack gap="3" data-testid="custom-shipments-table" data-layout="phone">
                  {writable && (
                    <PickAllLine
                      picked={picked.length}
                      all={allOnPage}
                      some={someOnPage}
                      disabled={pickableOnPage.length === 0 || (full && !someOnPage)}
                      onToggleAll={togglePage}
                      testId="custom-shipment-pick-all"
                      hintTestId="custom-shipments-hold-hint"
                    />
                  )}
                  {rows.map((s) => (
                    <ParcelPhoneBlock
                      key={s.id.toString()}
                      shipment={s}
                      teamName={ownerOf(s.teamId)}
                      byName={createdBy(s.createdByUserId)}
                      showTags={tagIds.length > 0}
                      courier={couriers.data?.get(s.shipmentChannelId.toString())}
                      term={search}
                      holds={writable}
                      picked={picked.includes(s.id.toString())}
                      onPick={pickableOnPage.includes(s.id.toString()) ? () => togglePick(s.id.toString()) : undefined}
                      onOpen={() => open(s)}
                    />
                  ))}
                </Stack>
              ) : (
                <Box overflowX="auto">
                  <Table.Root size="sm" data-testid="custom-shipments-table">
                    <Table.Header>
                      <Table.Row>
                        {writable && (
                          <Table.ColumnHeader width="1">
                            <Checkbox.Root
                              size="sm"
                              checked={allOnPage ? true : someOnPage ? "indeterminate" : false}
                              disabled={pickableOnPage.length === 0 || (full && !someOnPage)}
                              onCheckedChange={togglePage}
                              aria-label={t("customShipment.bulk.pickAll")}
                              data-testid="custom-shipment-pick-all"
                            >
                              <Checkbox.HiddenInput />
                              <Checkbox.Control />
                            </Checkbox.Root>
                          </Table.ColumnHeader>
                        )}
                        <Table.ColumnHeader aria-label={t("customShipment.table.parcel")} />
                        <Table.ColumnHeader>{t("customShipment.table.from")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.shipping")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.recipient")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.products")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.freight")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.kind")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.status")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.tags.column")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.created")}</Table.ColumnHeader>
                        {writable && <Table.ColumnHeader textAlign="end">{t("customShipment.table.actions")}</Table.ColumnHeader>}
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {rows.map((s) => (
                        <WarehouseRow
                          key={s.id.toString()}
                          shipment={s}
                          owner={ownerOf(s.teamId)}
                          ownerCode={teams.data?.[s.teamId.toString()]?.teamCode}
                          picturesFor={current.teamId}
                          createdBy={createdBy(s.createdByUserId)}
                          courier={couriers.data?.get(s.shipmentChannelId.toString())}
                          term={search}
                          writable={writable}
                          ticked={picked.includes(s.id.toString())}
                          tickOff={!toPick(s.status) || (full && !picked.includes(s.id.toString()))}
                          onTick={() => togglePick(s.id.toString())}
                          onPick={() => openPick([s.id])}
                          onHandover={() => setHanding(s)}
                          onOpen={() => open(s)}
                        />
                      ))}
                    </Table.Body>
                  </Table.Root>
                </Box>
              )}

              {!loading && (
                <GrowingPager
                  page={page}
                  onPageChange={setPage}
                  hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
                  resetKey={[tab, search, kind, tagIds.join(","), from.toString(), pageSize].join("|")}
                  pageSize={pageSize}
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  onPageSizeChange={(n) => {
                    setPageSize(n);
                    setPage(1);
                  }}
                  testId="custom-shipment-pager"
                />
              )}
            </Stack>
          </RefreshOverlay>
        </Tabs.Content>
      </Tabs.Root>

      {handing && <HandoverDialog shipment={handing} onClose={() => setHanding(null)} />}
      {phone && bulkBar}
    </Stack>
  );
}

/**
 * ONE PARCEL ON A DESKTOP — its box, its cells in the selling list's order, its next step, then its ⋯. *Dari* is the team
 * over its code; who asked is under the date it was asked for. The search reads no resi, so that is never marked.
 */
function WarehouseRow({
  shipment: s,
  owner,
  ownerCode,
  picturesFor,
  createdBy: by,
  courier,
  term,
  writable,
  ticked,
  tickOff,
  onTick,
  onPick,
  onHandover,
  onOpen,
}: {
  shipment: CustomShipment;
  owner: string;
  /** The team's code, once the team is read. */
  ownerCode?: string;
  picturesFor: bigint;
  createdBy: string;
  courier: ShipmentChannel | undefined;
  /** The list's search term — what it matched is marked yellow. */
  term: string;
  writable: boolean;
  ticked: boolean;
  tickOff: boolean;
  onTick: () => void;
  onPick: () => void;
  onHandover: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const menu = useCustomShipmentRowMenu(s, "warehouse");
  const resi = s.resi.trim();
  const about = s.kind === "RESTOCK_RESHIP" ? t("customShipment.detail.fromRestock", { id: s.restockId.toString() }) : s.recipient.phone;

  return (
    <>
      <RowMenu title={menu.title} items={menu.items} testId={`custom-shipment-row-menu-${s.id}`}>
        <Table.Row data-testid={`custom-shipment-row-${s.id}`} {...ROW_OPENS} onClick={onOpen}>
          {writable && (
            <Table.Cell onClick={(e) => e.stopPropagation()} cursor="default">
              <Checkbox.Root
                size="sm"
                checked={ticked}
                disabled={tickOff}
                onCheckedChange={onTick}
                aria-label={t("customShipment.bulk.pickOne", { id: s.id.toString() })}
                data-testid={`custom-shipment-pick-${s.id}`}
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control />
              </Checkbox.Root>
            </Table.Cell>
          )}
          <Table.Cell>
            <Span fontWeight="medium">
              <SearchMark text={`#${s.id}`} term={isRecordNumber(s.id, term) ? `#${s.id}` : undefined} />
            </Span>
          </Table.Cell>
          <Table.Cell minW="6.375rem" maxW="11rem" data-testid={`custom-shipment-other-${s.id}`}>
            <Stack gap="1" align="start" minW="0">
              <Span lineClamp={1}>{owner}</Span>
              {ownerCode && (
                <Badge colorPalette="gray" variant="subtle" data-testid={`custom-shipment-other-code-${s.id}`}>
                  {ownerCode}
                </Badge>
              )}
            </Stack>
          </Table.Cell>
          <Table.Cell>
            <Stack gap="0" align="start" minW="0">
              <ShipmentChannelBadge channelId={s.shipmentChannelId} channel={courier} />
              {/* Capped at a JNE number — the table is wide as it is; a longer one is whole in its tooltip. */}
              {resi !== "" && <CopyText value={resi} mono maxW="5.5rem" testId={`custom-shipment-resi-${s.id}`} />}
            </Stack>
          </Table.Cell>
          {/* WHO IT GOES TO — under the name the phone, or the restock a retur supplier is about, as the selling list says it. */}
          <Table.Cell maxW="14rem">
            <Stack gap="0" minW="0">
              <Span lineClamp={1} title={s.recipient.name} data-testid={`custom-shipment-recipient-${s.id}`}>
                <SearchMark text={s.recipient.name} term={term} />
              </Span>
              {about && (
                <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`custom-shipment-about-${s.id}`}>
                  {about}
                </Span>
              )}
            </Stack>
          </Table.Cell>
          <Table.Cell>
            <CustomShipmentItemsCell shipment={s} picturesFor={picturesFor} term={term} />
          </Table.Cell>
          {/* THE FREIGHT — what it cost (0 while there is none), and under it who pays; *Tanpa ongkir* stands alone. */}
          <Table.Cell data-testid={`custom-shipment-pay-${s.id}`}>
            <Stack gap="1" align="start">
              {s.payer !== "NONE" && (
                <Span fontSize="sm" whiteSpace="nowrap">
                  {(s.shippingCost ?? 0) > 0 ? formatRupiahNumber(s.shippingCost ?? 0) : "Rp -"}
                </Span>
              )}
              <Badge colorPalette="gray" variant="subtle">
                {t(payerKey(s.payer, "selling"))}
              </Badge>
            </Stack>
          </Table.Cell>
          <Table.Cell>
            <CustomShipmentKindBadge kind={s.kind} />
          </Table.Cell>
          <Table.Cell>
            <StatusWithGoodsMissing shipment={s} status={<CustomShipmentStatusBadge status={s.status} />} />
          </Table.Cell>
          <CustomShipmentTagCell
            parcel={s}
            identity={<CustomShipmentIdentityCard shipment={s} testId={`custom-shipment-list-tag-parcel-${s.id}`} />}
            tags={menu.tags}
          />
          <Table.Cell>
            <Stack gap="0" title={formatUnixDateTimeShortHover(s.createdAtUnix)}>
              <Span fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(s.createdAtUnix)} data-testid={`custom-shipment-when-${s.id}`}>
                {formatUnixDateTimeShort(s.createdAtUnix)}
              </Span>
              {by && (
                <Span fontSize="xs" color="fg.muted" truncate maxW="12rem" data-testid={`custom-shipment-created-by-${s.id}`}>
                  {t("customShipment.table.by", { name: by })}
                </Span>
              )}
            </Stack>
          </Table.Cell>
          {writable && (
            <Table.Cell textAlign="end">
              <Flex align="center" justify="flex-end" gap="1">
                {s.status === "REQUESTED" && (
                  <RowStepButton
                    prominent
                    icon={ClipboardList}
                    label={t("customShipment.actions.pick")}
                    fullLabel={t("customShipment.actions.pick")}
                    testId={`custom-shipment-step-pick-${s.id}`}
                    onClick={onPick}
                  />
                )}
                {s.status === "PICKED" && (
                  <RowStepButton
                    prominent
                    icon={Truck}
                    label={t("customShipment.actions.handoverShort")}
                    fullLabel={t("customShipment.actions.handover")}
                    testId={`custom-shipment-step-handover-${s.id}`}
                    onClick={onHandover}
                  />
                )}
                <RowMenuDots label={t("customShipment.actions.menu")} testId={`custom-shipment-actions-${s.id}`} />
              </Flex>
            </Table.Cell>
          )}
        </Table.Row>
      </RowMenu>
      {menu.dialog}
    </>
  );
}
