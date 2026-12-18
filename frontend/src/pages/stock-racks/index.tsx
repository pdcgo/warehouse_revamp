import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Avatar,
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  HStack,
  Heading,
  Icon,
  IconButton,
  Span,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { ArrowRightLeft, ClipboardCheck, Pencil, Plus, SearchX, Warehouse } from "lucide-react";

import { rpcError } from "../../api/clients";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { RowMenuButton, type RowMenuItem } from "../../components/chrome/RowMenu";
import { SortableHeader, type SortState } from "../../components/chrome/SortableHeader";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { IconHint } from "../../components/feedback/IconHint";
import { ImagePreview } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { AdjustStockDialog } from "../../features/stock/AdjustStockDialog";
import { MoveRackDialog } from "../../features/stock/MoveRackDialog";
import { RackFormDialog } from "../../features/stock/RackFormDialog";
import { type RackSortKey, useStockRacks } from "../../features/stock/queries";
import { isWarehouseAdmin } from "../../features/stock/warehouseAdmin";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import type { Rack } from "../../gen/warehouse/stock/v1/rack_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { formatUnixDate } from "../../lib/datetime";
import { boolCodec, nullableCodec, sortCodec, textCodec, useUrlState } from "../../lib/urlState";
import { useDebounced } from "../../lib/useDebounced";
import { RackSortSelect } from "./components/RackSortSelect";

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const SORT_CODEC = nullableCodec(sortCodec<RackSortKey>(["name", "skuCount", "skuSum", "createdAt"]));

// StockRacksPage — a warehouse's racks, stock_thoni's rules (docs/business/stock_thoni/rack_flow.md) in the LOOK of the
// existing racks page (tampilan-ikut-layar-yang-ada): its header, search row, columns, empty mark, phone blocks, pager.
//
//   Rak                                                                   [+ Rak Baru]
//   Rak di gudang ini — tempat barang disimpan, dan apa isinya.
//   [⌕ Cari nama rak   ×]  [☐ Hanya rak kosong]
//   Rak               SKU ↕   Unit ↕   Dibuat ↕                    Aksi
//   ▣ A-01                1       60   12 Nov 2026            [☑][⇄][✎]
//   ▣ B-02 [Kosong]       0        0   12 Nov 2026            [☑][⇄][✎]
//
// What it does NOT carry from that page: a code and a description (a rack is a name and a picture here), the figure
// strip and the delete (rak-tidak-bisa-dihapus). A row opens the rack's own page (pages/stock-rack-detail).
// The rules it keeps:
//  - a rack's figures are what it holds, good and broken together (isi-rak-menjumlah-baik-dan-rusak);
//  - it sorts by SKU count, unit count, created date or name, each ending on id (urutan-rak-diakhiri-id);
//  - "empty only" finds the racks holding nothing.
export function StockRacksPage() {
  const { current } = useTeam();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();

  // In the URL, so Back from a rack's page finds the same list (a-lists-filters-live-in-the-url).
  const [q, setQ] = useUrlState("q", "", textCodec);
  const [emptyOnly, setEmptyOnly] = useUrlState("empty", false, boolCodec);
  const [sort, setSort] = useUrlState<SortState<RackSortKey> | null>("sort", null, SORT_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // The form, open on a new rack (`{}`) or on the rack being renamed; null when shut.
  const [form, setForm] = useState<{ rack?: Rack } | null>(null);
  // The rack whose goods are being moved; null when shut.
  const [moving, setMoving] = useState<Rack | null>(null);
  // The rack whose stock is being adjusted; null when shut.
  const [adjusting, setAdjusting] = useState<Rack | null>(null);
  // The rack whose photo is open big; null when shut.
  const [viewing, setViewing] = useState<Rack | null>(null);

  const term = useDebounced(q.trim());
  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  // Only the warehouse's admin makes or renames a rack (rack_flow.md) and adjusts its stock; every member searches them.
  const canManage = isWarehouse && current !== null && canWrite(current) && isWarehouseAdmin(current.role);

  // Every member moves goods, not only the admin (pindah-rak-oleh-semua-anggota-utuh-atau-ditolak).
  const canMove = isWarehouse && current !== null && canWrite(current);

  const query = useStockRacks({ warehouseId, q: term, emptyOnly, sort, page, pageSize });
  const racks = query.data?.racks ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const error = query.isError ? rpcError(query.error) : "";
  const filtering = (q.trim() !== "" ? 1 : 0) + (emptyOnly ? 1 : 0);

  function refilter(change: () => void) {
    change();
    setPage(1);
  }
  const sortBy = (next: SortState<RackSortKey> | null) => refilter(() => setSort(next));
  const clearFilters = () =>
    refilter(() => {
      setQ("");
      setEmptyOnly(false);
    });

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("stock.racks.title")}</Heading>
        <Text color="fg.muted" data-testid="racks-warehouse-only">
          {t("stock.racks.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  const isEmpty = (rack: Rack) => rack.skuSum === 0n;
  const open = (rack: Rack) => navigate(`/stock/racks/${rack.id}`, { state: fromHere(location) });

  // KOSONG — a rack holding nothing, said in the plain tone: the one to put a delivery away into.
  const emptyBadge = (rack: Rack) => (
    <Badge colorPalette="gray" flexShrink={0} data-testid={`rack-empty-${rack.id}`}>
      {t("stock.racks.emptyBadge")}
    </Badge>
  );

  // The photo opens big without opening the rack (a-small-picture-opens-its-preview); a rack with none shows the icon.
  const picture = (rack: Rack) => {
    const avatar = (
      <Avatar.Root shape="rounded" size="xs" colorPalette="gray" flexShrink={0}>
        <Avatar.Fallback>
          <Icon as={Warehouse} boxSize="4" />
        </Avatar.Fallback>
        <Avatar.Image src={rack.imageUrl} alt="" />
      </Avatar.Root>
    );
    if (!rack.imageUrl) return avatar;

    return (
      <Button
        variant="plain"
        p="0"
        h="auto"
        minW="auto"
        borderWidth="0"
        flexShrink={0}
        cursor="zoom-in"
        aria-label={t("productListItem.viewImage", { name: rack.name })}
        data-testid={`rack-photo-${rack.id}`}
        onClick={(e) => {
          e.stopPropagation();
          setViewing(rack);
        }}
      >
        {avatar}
      </Button>
    );
  };

  // The row's three acts, ALWAYS three, the ones that cannot be taken greyed (aksi-rak-tiga-tombol-sebaris): adjust its
  // stock (the admin — an EMPTY rack too, goods are found there), move its goods (any member, a rack holding something),
  // rename it (the admin). Icons in the table's row, the ⋯'s sheet on a phone.
  const actions = (rack: Rack): RowMenuItem[] => [
    {
      id: "adjust",
      label: t("inventory.adjust"),
      icon: ClipboardCheck,
      testId: `adjust-rack-${rack.id}`,
      disabled: !canManage,
      hint: canManage ? undefined : t("stock.racks.adminOnly"),
      onSelect: () => setAdjusting(rack),
    },
    {
      id: "move",
      label: t("inventory.move"),
      icon: ArrowRightLeft,
      testId: `move-rack-${rack.id}`,
      disabled: isEmpty(rack),
      hint: isEmpty(rack) ? t("stock.racks.nothingHere") : undefined,
      onSelect: () => setMoving(rack),
    },
    {
      id: "edit",
      label: t("racks.editAction"),
      icon: Pencil,
      testId: `edit-rack-${rack.id}`,
      disabled: !canManage,
      hint: canManage ? undefined : t("stock.racks.adminOnly"),
      onSelect: () => setForm({ rack }),
    },
  ];

  function list() {
    if (racks.length === 0 && !error) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint).
      return filtering > 0 ? (
        <EmptyHint
          icon={SearchX}
          title={t("stock.racks.none")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" onClick={clearFilters}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="racks-none-match"
        />
      ) : (
        <EmptyHint
          icon={Warehouse}
          title={t("stock.racks.empty")}
          description={t("stock.racks.emptyHint")}
          action={
            canManage && (
              <Button colorPalette="brand" onClick={() => setForm({})}>
                <Icon as={Plus} boxSize="4" />
                {t("stock.racks.form.newRack")}
              </Button>
            )
          }
          testId="racks-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH RACK AS A BLOCK (a-phone-reads-each-line-as-a-block):
      //
      //   ▣ A-02 [Kosong]                               [⋯]
      //     1 SKU · 40 unit
      return (
        <Stack gap="3" data-testid="racks-table">
          {racks.map((rack) => (
            <HStack
              key={rack.id.toString()}
              data-testid={`rack-row-${rack.id}`}
              borderWidth="1px"
              borderRadius="md"
              p="4"
              gap="3"
              cursor="pointer"
              _active={{ bg: "bg.muted" }}
              onClick={() => open(rack)}
            >
              {picture(rack)}
              <Stack gap="1" flex="1" minW="0">
                <Flex align="center" gap="2">
                  <Text fontWeight="bold" truncate>
                    {rack.name}
                  </Text>
                  {isEmpty(rack) && emptyBadge(rack)}
                </Flex>
                <Text fontSize="sm" data-testid={`rack-holds-${rack.id}`}>
                  {t("stock.racks.skuCount", { count: Number(rack.skuCount) })}
                  {" · "}
                  <Span fontWeight="bold">{t("stock.racks.unitCount", { count: Number(rack.skuSum) })}</Span>
                </Text>
              </Stack>
              <RowMenuButton
                title={rack.name}
                items={canMove ? actions(rack) : []}
                label={t("stock.racks.table.actions")}
                testId={`rack-actions-${rack.id}`}
                menuTestId={`rack-row-menu-${rack.id}`}
              />
            </HStack>
          ))}
        </Stack>
      );
    }

    return (
      // The table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="racks-table">
          <Table.Header>
            <Table.Row>
              <SortableHeader column="name" label={t("stock.racks.table.rack")} sort={sort} onSortChange={sortBy} firstDir="asc" testId="rack-sort-name" />
              <SortableHeader column="skuCount" label={t("stock.racks.table.skuCount")} sort={sort} onSortChange={sortBy} end testId="rack-sort-sku-count" />
              <SortableHeader column="skuSum" label={t("stock.racks.table.skuSum")} sort={sort} onSortChange={sortBy} end testId="rack-sort-sku-sum" />
              <SortableHeader column="createdAt" label={t("stock.racks.table.createdAt")} sort={sort} onSortChange={sortBy} testId="rack-sort-created" />
              {canMove && (
                <Table.ColumnHeader textAlign="end">
                  {t("stock.racks.table.actions")}
                </Table.ColumnHeader>
              )}
            </Table.Row>
          </Table.Header>

          <Table.Body>
            {racks.map((rack) => (
              <Table.Row
                key={rack.id.toString()}
                data-testid={`rack-row-${rack.id}`}
                cursor="pointer"
                onClick={() => open(rack)}
              >
                {/* The name is what is written on the shelf, so it carries the row; an empty rack says so UNDER it,
                    where a row's status sits (one-context-per-column-and-never-three-lines). */}
                <Table.Cell whiteSpace="nowrap">
                  <HStack gap="3">
                    {picture(rack)}
                    <Stack gap="1" align="start">
                      <Text fontWeight="bold">{rack.name}</Text>
                      {isEmpty(rack) && emptyBadge(rack)}
                    </Stack>
                  </HStack>
                </Table.Cell>
                {/* Both shown at 0 too — an empty rack is the one worth knowing about. */}
                <Table.Cell textAlign="end" data-testid={`rack-sku-count-${rack.id}`}>
                  {rack.skuCount.toString()}
                </Table.Cell>
                <Table.Cell textAlign="end" fontWeight="bold" data-testid={`rack-sku-sum-${rack.id}`}>
                  {rack.skuSum.toLocaleString("id-ID")}
                </Table.Cell>
                <Table.Cell color="fg.muted" whiteSpace="nowrap">
                  {rack.createdAt ? formatUnixDate(rack.createdAt.seconds) : "—"}
                </Table.Cell>
                {canMove && (
                  <Table.Cell textAlign="end" cursor="default" onClick={(e) => e.stopPropagation()}>
                    <HStack gap="1" justify="flex-end">
                      {actions(rack).map((act) => (
                        <IconHint key={act.id} hint={act.hint ? `${act.label} · ${act.hint}` : act.label}>
                          {/* The span hears the pointer where a greyed button does not. */}
                          <Span display="inline-flex">
                            <IconButton
                              size="xs"
                              variant="ghost"
                              aria-label={act.label}
                              disabled={act.disabled}
                              data-testid={act.testId}
                              onClick={act.onSelect}
                            >
                              <Icon as={act.icon} boxSize="4" />
                            </IconButton>
                          </Span>
                        </IconHint>
                      ))}
                    </HStack>
                  </Table.Cell>
                )}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    <Stack gap="section" animationStyle="enter" data-testid="racks-page">
      {/* THE PAGE NAMES ITSELF, a line under it on what it is; the team switcher names the team. On a phone the
          header's action is its icon (a-phone-header-action-is-an-icon). */}
      <Flex align="flex-start" gap="card">
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("stock.racks.title")}</Heading>
          <Text fontSize="sm" color="fg.muted">
            {t("stock.racks.lead")}
          </Text>
        </Stack>
        {!canManage ? null : isMobile ? (
          <CompactActions
            menuLabel={t("stock.racks.table.actions")}
            actions={[
              {
                id: "new",
                label: t("stock.racks.form.newRack"),
                icon: Plus,
                primary: true,
                testId: "open-create-rack",
                onClick: () => setForm({}),
              },
            ]}
          />
        ) : (
          <Button colorPalette="brand" flexShrink={0} data-testid="open-create-rack" onClick={() => setForm({})}>
            <Icon as={Plus} boxSize="4" />
            {t("stock.racks.form.newRack")}
          </Button>
        )}
      </Flex>

      <FilterBar testId="racks-filter" active={filtering > 0} count={filtering} onClear={clearFilters}>
        <FilterSearch
          value={q}
          onChange={(value) => refilter(() => setQ(value))}
          placeholder={t("stock.racks.search")}
          testId="rack-search"
        />
        <FilterField testId="racks-empty-filter">
          <Checkbox.Root
            checked={emptyOnly}
            onCheckedChange={(e) => refilter(() => setEmptyOnly(!!e.checked))}
            data-testid="racks-empty-only"
          >
            <Checkbox.HiddenInput />
            <Checkbox.Control />
            <Checkbox.Label>{t("stock.racks.emptyOnly")}</Checkbox.Label>
          </Checkbox.Root>
        </FilterField>
        {/* No headings to tap on a phone, so the sort moves into the filter sheet (a-table-sorts-from-its-headings). */}
        {isMobile && (
          <FilterField testId="racks-sort-field">
            <RackSortSelect value={sort} onChange={sortBy} />
          </FilterField>
        )}
      </FilterBar>

      {error && (
        <Text color="error.fg" data-testid="racks-error">
          {error}
        </Text>
      )}

      {query.isPending ? (
        <ListSkeleton testId="racks-loading" />
      ) : (
        <Box animationStyle="swap">
          <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
        </Box>
      )}

      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[term, emptyOnly, sort ? `${sort.by}:${sort.dir}` : "", pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="racks-pager"
      />

      <ImagePreview
        target={viewing?.imageUrl ? { src: viewing.imageUrl, title: viewing.name } : null}
        onClose={() => setViewing(null)}
      />

      {adjusting && (
        <AdjustStockDialog
          key={`adjust-${adjusting.id}`}
          warehouseId={current.teamId}
          from={{ rack: { id: adjusting.id, name: adjusting.name } }}
          open
          onOpenChange={(o) => {
            if (!o) setAdjusting(null);
          }}
        />
      )}

      {moving && (
        <MoveRackDialog
          key={`move-${moving.id}`}
          warehouseId={current.teamId}
          from={{ rack: { id: moving.id, name: moving.name } }}
          open
          onOpenChange={(o) => {
            if (!o) setMoving(null);
          }}
        />
      )}

      {/* One form, a new rack or the row being renamed. Keyed so it opens fresh each time. */}
      {form && (
        <RackFormDialog
          key={form.rack?.id.toString() ?? "new"}
          warehouseId={current.teamId}
          rack={form.rack}
          open
          onOpenChange={(o) => {
            if (!o) setForm(null);
          }}
        />
      )}
    </Stack>
  );
}
