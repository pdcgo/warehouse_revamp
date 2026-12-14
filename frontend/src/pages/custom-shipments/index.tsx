import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Box, Button, Flex, Heading, Icon, Spacer, Span, Spinner, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { PackageOpen, Plus, SearchX } from "lucide-react";

import { rpcError } from "../../api/clients";
import { personName } from "../../lib/users";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useCanWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useActors } from "../../features/users/queries";
import type { CustomShipment, CustomShipmentKind } from "../../features/customShipment/customShipments";
import {
  CUSTOM_SHIPMENTS_PATH,
  STATUS_TABS,
  customShipmentPath,
  statusTab,
} from "../../features/customShipment/customShipments";
import { useCustomShipments } from "../../features/customShipment/queries";
import { CustomShipmentKindBadge, CustomShipmentStatusBadge } from "../../features/customShipment/CustomShipmentBadges";
import { CustomShipmentBlock, ItemsLine, PayLine } from "../../features/customShipment/CustomShipmentBlock";
// #207 — a row's acts are its menu: right-click on a desktop row, the block's ⋯ on a phone
// (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) — Ubah Tag, Ubah Ongkir, Batalkan.
import { useCustomShipmentRowMenu } from "../../features/customShipment/rowMenu";
// The *Barang tidak ketemu* badge beside the status while the parcel waits on the team — on BOTH lists, the team's and
// the warehouse's queue (backlog #88 P6, the-goods-missing-badge-is-on-both-lists); the status alone without a note.
import { StatusWithGoodsMissing } from "../../features/customShipment/GoodsMissing";
import { useIsMobile } from "../../layouts/shell";
import { CompactActions } from "../../components/chrome/CompactActions";
import { RowMenu, RowMenuDots } from "../../components/chrome/RowMenu";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import { ChoiceFilter } from "../../components/pickers/ChoiceFilter";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { idCodec, oneOfCodec, optionalCodec, textCodec, useUrlState } from "../../lib/urlState";
import { useDebounced } from "../../lib/useDebounced";
// Backlog #101 — the inbound reshipping parcels beside the outbound ones (custom shipments go both ways).
import { SellingInboundRows } from "../../features/restockResolution/InboundRows";
// Backlog #193 — the parcels' tags: a Tag column, a line of chips per phone block, and the Tag filter
// (custom-shipments-have-their-own-tag-list, on the accepted order-tag design: the-order-tags-prototype-is-accepted);
// #202 — the row also tags the parcel, in a popover under its Tag cell (custom-shipment-tags-are-edited-in-the-row-too),
// opened since #207 from the row's menu (*Ubah Tag*).
import { CustomShipmentRowTags } from "../../features/customShipment/tags/CustomShipmentRowTags";
import { CustomShipmentTagFilter } from "../../features/customShipment/tags/CustomShipmentTagFilter";
import { NO_TAGS, TAGS_CODEC } from "../../features/customShipment/tags/customShipmentTags";
import { NO_CUSTOM_SHIPMENT_TAGS, useCustomShipmentTagCatalogue } from "../../features/customShipment/tags/tagQueries";

const STATUS_CODEC = oneOfCodec(STATUS_TABS.map((tab) => tab.value));
// "reshipping" (#101) — the supplier's reshipping, the inbound kind: the seller's third pick (the warehouse's queue holds
// only what it ships, so its strip offers two).
const KIND_CODEC = optionalCodec(oneOfCodec<"sample" | "reship" | "reshipping">(["sample", "reship", "reshipping"]));
const KIND_OF: Record<"sample" | "reship", CustomShipmentKind> = { sample: "SAMPLE", reship: "RESTOCK_RESHIP" };
const PAGE_SIZE_OPTIONS = [10, 20, 50];

/** KIRIM PAKET — the selling team's own parcels (the-selling-team-asks-the-warehouse-ships). */
export function CustomShipmentSellingPage() {
  return <CustomShipmentList side="selling" />;
}

/** The warehouse's parcels to ship — the queue it picks, packs and hands over from. */
export function CustomShipmentWarehousePage() {
  return <CustomShipmentList side="warehouse" />;
}

// ONE LIST, TWO READERS — as the transfer's two lists are one shape (the-transfer-lists-read-as-blocks-on-a-phone):
//
//   the team        its own parcels: ＋ Paket Baru, the warehouse it ships from, the sample's value, its ongkir
//   the warehouse   the parcels it ships: whose they are, no money but the ongkir IT paid
//                   (a-warehouse-sees-no-seller-money, the-warehouse-sees-the-ongkir-it-paid); a row opens its pick page
//
// The strip, then the STATUS TABS, as the accepted transfer lists draw them; the KIND is a filter in the strip — one
// fixed choice of two (components/pickers/ChoiceFilter), so a second tab row is not stacked on the first. Every pick lives in the URL
// (a-lists-filters-live-in-the-url).
//
// A ROW'S ACTS ARE ITS MENU (#207): none is the team's next step, so the row carries no button and no ⋯ — a right-click
// on it (the block's ⋯ on a phone) offers Ubah Tag to anyone who may tag, and the team's Ubah Ongkir / Batalkan.
//
// EVERY FILTER IS THE SERVER'S — CustomShipmentList is paged, so a filter on the client would narrow one page and lie
// about the rest. The free text goes as typed, however short (the server answers a one-letter term too), after a
// typing pause so a word is one request rather than one per letter.
function CustomShipmentList({ side }: { side: "selling" | "warehouse" }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { current } = useTeam();
  const phone = useIsMobile();
  const mySide = current?.teamType === TeamType.SELLING ? "selling" : current?.teamType === TeamType.WAREHOUSE ? "warehouse" : null;

  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [kind, setKind] = useUrlState("kind", undefined, KIND_CODEC);
  const [warehouseFilter, setWarehouseFilter] = useUrlState("warehouse", 0n, idCodec);
  // THE TAG FILTER (#193): several tags of the parcels' one list, a parcel shown when it carries ANY of them, in the
  // address (`?tag=1,2`) like every filter, sent as the list's `tag_ids` — the server narrows the rows and the count alike.
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const active = statusTab(tab);
  const q = useDebounced(search, 300);
  const query = useCustomShipments({
    // Only this side's team asks — another team type draws the one line below and reads nothing.
    teamId: mySide === side ? current?.teamId : undefined,
    status: active.status,
    kind: kind && kind !== "reshipping" ? KIND_OF[kind] : undefined,
    inboundKind: side === "selling" && kind === "reshipping",
    q,
    warehouseId: side === "selling" ? warehouseFilter : 0n,
    tagIds,
    page,
    pageSize,
  });
  // #101: the selling team's list answers its inbound parcels too (the server's — they sit under Semua: their steps are a
  // restock box's, not the outbound tabs'); the inbound kind picked holds only them. Drawn above the page's outbound rows.
  const rows = query.data?.shipments ?? [];
  const inbound = side === "selling" ? (query.data?.inbound ?? []) : [];
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";
  const teams = useTeamsByIds({ ids: rows.map((s) => (side === "selling" ? s.warehouseId : s.teamId)) });
  const couriers = useShipmentChannelsByIds(rows.map((s) => s.shipmentChannelId));
  const actors = useActors(rows.map((s) => s.createdByUserId));
  // The Tag filter's options — the parcels' one list, every team's (a picker feed).
  const tagCatalogue = useCustomShipmentTagCatalogue(mySide === side ? current?.teamId : undefined).data ?? NO_CUSTOM_SHIPMENT_TAGS;

  const filtered = search !== "" || kind !== undefined || (side === "selling" && warehouseFilter > 0n) || tagIds.length > 0;
  const writable = side === "selling" && canWrite(current);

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

  if (!current || mySide !== side) {
    return (
      <Text color="fg.muted" data-testid="custom-shipment-wrong-team">
        {t(side === "selling" ? "customShipment.sellingOnly" : "customShipment.warehouseOnly")}
      </Text>
    );
  }

  const otherTeam = (id: bigint) => teams.data?.[id.toString()]?.name || t("customShipment.teamRef", { id: id.toString() });
  const createdBy = (id: bigint) =>
    id === 0n ? "" : personName(actors.data?.get(id.toString()), t("customShipment.userRef", { id: id.toString() }));
  const openNew = () => navigate(`${CUSTOM_SHIPMENTS_PATH}/new`);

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

    const whole = active.status === undefined;

    return (
      <EmptyHint
        icon={PackageOpen}
        title={
          whole
            ? t(side === "selling" ? "customShipment.empty" : "customShipment.emptyWarehouse")
            : t("customShipment.emptyTab", { status: t(active.labelKey).toLowerCase() })
        }
        description={whole && side === "selling" ? t("customShipment.emptyHint") : undefined}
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

  const title = t(side === "selling" ? "customShipment.title" : "customShipment.titleWarehouse");

  return (
    <Stack gap="section" data-testid={`custom-shipments-${side}`}>
      {phone ? (
        // ON A PHONE THE PAGE NAMES ITSELF (the-phone-shell-has-no-top-bar); Paket Baru is its ＋
        // (a-phone-header-action-is-an-icon).
        <Flex align="center" gap="2" data-layout="phone">
          <Heading size="md" flex="1" minW="0">
            {title}
          </Heading>
          {writable && (
            <CompactActions
              menuLabel={t("customShipment.actions.menu")}
              actions={[
                { id: "create", label: t("customShipment.new"), icon: Plus, primary: true, testId: "open-create-custom-shipment", onClick: openNew },
              ]}
            />
          )}
        </Flex>
      ) : (
        writable && (
          <Flex align="center" gap="card">
            <Spacer />
            <Button size="xs" colorPalette="brand" data-testid="open-create-custom-shipment" onClick={openNew}>
              <Icon as={Plus} boxSize="4" />
              {t("customShipment.new")}
            </Button>
          </Flex>
        )
      )}

      <FilterBar
        active={filtered}
        count={
          (search !== "" ? 1 : 0) +
          (kind !== undefined ? 1 : 0) +
          (side === "selling" && warehouseFilter > 0n ? 1 : 0) +
          (tagIds.length > 0 ? 1 : 0)
        }
        testId="custom-shipment-filters"
        onClear={clear}
      >
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("customShipment.searchPlaceholder")}
          testId="custom-shipment-search"
        />
        <FilterField w="13rem" testId="custom-shipment-kind-filter">
          <ChoiceFilter
            value={kind}
            onChange={(value) => refilter(() => setKind(value))}
            options={[
              { value: "sample", label: t("customShipment.kind.sample") },
              { value: "reship", label: t("customShipment.kind.reship") },
              ...(side === "selling" ? [{ value: "reshipping" as const, label: t("restockResolution.inbound.kind") }] : []),
            ]}
            placeholder={t("customShipment.kindAll")}
            testId="custom-shipment-kind"
          />
        </FilterField>
        {side === "selling" && (
          <FilterField w="15rem" testId="custom-shipment-warehouse-filter">
            <TeamSelect
              value={warehouseFilter > 0n ? warehouseFilter : undefined}
              teamType={TeamType.WAREHOUSE}
              placeholder={t("customShipment.warehouseAll")}
              onChange={(id) => refilter(() => setWarehouseFilter(id))}
            />
          </FilterField>
        )}
        {/* THE TAG FILTER, last in the strip — after the warehouse's on the team's list, after the kind on the warehouse's
            (as the order lists put theirs after the shop's and beside the courier's). */}
        <FilterField w="15rem" testId="custom-shipment-tag-filter">
          <CustomShipmentTagFilter tags={tagCatalogue} value={tagIds} onChange={(ids) => refilter(() => setTagIds(ids))} />
        </FilterField>
      </FilterBar>

      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value as typeof tab))} lazyMount unmountOnExit>
        <Tabs.List overflowX="auto" overflowY="hidden" {...(phone ? { flexWrap: "nowrap", css: { scrollbarWidth: "none" } } : {})}>
          {STATUS_TABS.map((item) => (
            <Tabs.Trigger
              key={item.value}
              value={item.value}
              flexShrink={phone ? 0 : undefined}
              data-testid={`custom-shipment-tab-${item.value}`}
            >
              {t(item.labelKey)}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value={tab}>
          <RefreshOverlay busy={refreshing}>
            <Stack gap="section">
              {error && (
                <Text color="error.fg" data-testid="custom-shipments-error">
                  {error}
                </Text>
              )}

              {loading ? (
                <Spinner colorPalette="brand" data-testid="custom-shipments-loading" />
              ) : rows.length === 0 && inbound.length === 0 ? (
                !error && emptyHint()
              ) : phone ? (
                <Stack gap="3" data-testid="custom-shipments-table" data-layout="phone">
                  <SellingInboundRows parcels={inbound} phone />
                  {rows.map((s) => (
                    <CustomShipmentBlock
                      key={s.id.toString()}
                      shipment={s}
                      side={side}
                      otherTeam={otherTeam(side === "selling" ? s.warehouseId : s.teamId)}
                      createdBy={createdBy(s.createdByUserId)}
                      courier={couriers.data?.get(s.shipmentChannelId.toString())}
                      onOpen={() => navigate(customShipmentPath(s.id))}
                    />
                  ))}
                </Stack>
              ) : (
                <Box overflowX="auto">
                  <Table.Root size="sm" data-testid="custom-shipments-table">
                    <Table.Header>
                      <Table.Row>
                        <Table.ColumnHeader>{t("customShipment.table.parcel")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.kind")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.recipient")}</Table.ColumnHeader>
                        <Table.ColumnHeader>
                          {t(side === "selling" ? "customShipment.table.warehouse" : "customShipment.table.owner")}
                        </Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.products")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.shipping")}</Table.ColumnHeader>
                        {/* The parcel's tags (#193), right before the dates on both lists — where the order and restock lists
                            carry theirs (after whose it is / its status — here the status sits under the parcel's number).
                            Two chips + N, two lines at most, the system's first. */}
                        <Table.ColumnHeader>{t("customShipment.tags.column")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("customShipment.table.created")}</Table.ColumnHeader>
                        {side === "selling" && <Table.ColumnHeader textAlign="end">{t("customShipment.table.value")}</Table.ColumnHeader>}
                        {/* THE ⋯ COLUMN (owner, 2026-12-01: *"three dot in right is better than right click"*): a row's acts
                            open from the ⋯ at its right end, a right-click as the shortcut — for anyone who may act (a
                            monitor has none, so no column). */}
                        {canWrite(current) && <Table.ColumnHeader textAlign="end">{t("customShipment.table.actions")}</Table.ColumnHeader>}
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      <SellingInboundRows parcels={inbound} phone={false} />
                      {rows.map((s) => (
                        <CustomShipmentTableRow
                          key={s.id.toString()}
                          shipment={s}
                          side={side}
                          otherTeam={otherTeam(side === "selling" ? s.warehouseId : s.teamId)}
                          createdBy={createdBy(s.createdByUserId)}
                          courier={couriers.data?.get(s.shipmentChannelId.toString())}
                          onOpen={() => navigate(customShipmentPath(s.id))}
                        />
                      ))}
                    </Table.Body>
                  </Table.Root>
                </Box>
              )}

              {/* The pager is always on screen (the-pager-is-always-on-screen, every-list-pages-with-the-growing-pager). */}
              {!loading && (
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
              )}
            </Stack>
          </RefreshOverlay>
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}

/**
 * ONE PARCEL ON A DESKTOP — a row of the table, its acts in its right-click menu (#207). The menu's dialogs are mounted
 * beside the row, never inside it, so a click in one never reaches the row's own click (which opens the parcel).
 */
function CustomShipmentTableRow({
  shipment: s,
  side,
  otherTeam,
  createdBy: by,
  courier,
  onOpen,
}: {
  shipment: CustomShipment;
  side: "selling" | "warehouse";
  otherTeam: string;
  createdBy: string;
  courier: ShipmentChannel | undefined;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const menu = useCustomShipmentRowMenu(s, side);
  const acting = useCanWrite();

  return (
    <>
      <RowMenu title={menu.title} items={menu.items} testId={`custom-shipment-row-menu-${s.id}`}>
        <Table.Row data-testid={`custom-shipment-row-${s.id}`} cursor="pointer" onClick={onOpen}>
          {/* ONE CONTEXT PER CELL, NEVER THREE LINES (one-context-per-column-and-never-three-lines): the parcel and where it
              stands; its kind; who it goes to; the other end; what is in it; how it travels and who pays; its tags; when
              and by whom it was asked for; the sample's value (the team's). */}
          <Table.Cell>
            <Stack gap="1" align="start">
              <Span fontWeight="medium">#{s.id.toString()}</Span>
              <StatusWithGoodsMissing shipment={s} status={<CustomShipmentStatusBadge status={s.status} />} />
            </Stack>
          </Table.Cell>
          <Table.Cell>
            <CustomShipmentKindBadge kind={s.kind} />
          </Table.Cell>
          <Table.Cell data-testid={`custom-shipment-recipient-${s.id}`}>
            <Stack gap="0">
              <Span>{s.recipient.name}</Span>
              <Span fontSize="xs" color="fg.muted">
                {s.recipient.phone}
              </Span>
            </Stack>
          </Table.Cell>
          <Table.Cell data-testid={`custom-shipment-other-${s.id}`}>{otherTeam}</Table.Cell>
          <Table.Cell>
            <ItemsLine shipment={s} />
          </Table.Cell>
          <Table.Cell>
            <Stack gap="0" align="start">
              <ShipmentChannelBadge channelId={s.shipmentChannelId} channel={courier} />
              <PayLine shipment={s} side={side} />
            </Stack>
          </Table.Cell>
          <Table.Cell data-testid={`custom-shipment-list-tags-cell-${s.id}`}>
            <CustomShipmentRowTags parcel={s} phone={false} tags={menu.tags} />
          </Table.Cell>
          <Table.Cell>
            <Stack gap="0">
              <Span fontSize="sm" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(s.createdAtUnix)} data-testid={`custom-shipment-when-${s.id}`}>
                {formatUnixDateTimeShort(s.createdAtUnix)}
              </Span>
              {by && (
                <Span fontSize="xs" color="fg.muted">
                  {t("customShipment.table.by", { name: by })}
                </Span>
              )}
            </Stack>
          </Table.Cell>
          {side === "selling" && (
            <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`custom-shipment-value-${s.id}`}>
              {s.kind === "SAMPLE" ? formatRupiahNumber(s.total ?? 0) : "—"}
            </Table.Cell>
          )}
          {acting && (
            <Table.Cell textAlign="end">
              <RowMenuDots label={t("customShipment.actions.menu")} testId={`custom-shipment-actions-${s.id}`} />
            </Table.Cell>
          )}
        </Table.Row>
      </RowMenu>
      {menu.dialog}
    </>
  );
}
