import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Badge, Box, Button, Flex, HStack, Heading, Icon, IconButton, Stack, Table, Text } from "@chakra-ui/react";
import { Archive, ArrowLeft, Factory, Pencil, RotateCcw, SearchX, Trash2 } from "lucide-react";
import { rpcError } from "../../api/clients";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { SupplierStatus } from "../../gen/warehouse/supplier/v1/supplier_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { canManageSuppliers } from "../../lib/roles";
import { ChannelTypes } from "../../features/suppliers/ChannelTypes";
import {
  type ManagedSupplier,
  type SupplierSortKey,
  useDeleteSupplier,
  useSuppliers,
} from "../../features/suppliers/queries";
import { useIsMobile } from "../../layouts/shell";
import { PRESSABLE } from "../../lib/motion";
import { enumCodec, idCodec, nullableCodec, sortCodec, textCodec, useUrlState } from "../../lib/urlState";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { SortableHeader, type SortState } from "../../components/chrome/SortableHeader";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { MARKETPLACES, MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { SupplierFormDialog } from "../../features/suppliers/SupplierFormDialog";
import { useSupplierArchive } from "../../features/suppliers/useSupplierArchive";
import { SupplierSortSelect } from "./components/SupplierSortSelect";
import {
  NO_FIGURE_RANGES,
  rangesOn,
  SupplierRangeFilters,
  useUrlFigureRanges,
} from "../../features/suppliers/SupplierRangeFilter";
import {
  NO_FIGURE_MARKS,
  SupplierFigureCells,
  SupplierFigureHeaders,
  SupplierFigureLines,
} from "../../features/suppliers/SupplierFigures";
import { useSupplierGoods } from "../../features/suppliers/goods";
import { SupplierWarehouseFilter } from "../../features/suppliers/SupplierWarehouseFilter";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// SuppliersPage manages the CURRENT team's suppliers — the vendors it buys stock from
// (docs/business/supplier, manage-and-discover-are-two-pages: this is the MANAGE page; searching every team's
// suppliers is Discover Suppliers, a page of its own).
//
// Only a selling team has suppliers (only-a-selling-team-has-suppliers), so only a selling team gets New,
// Edit and Delete. Every RPC carries `current.teamId` in its body — the team is the scope.
//
// THE SCREEN RULES (owner: *"sekarang ke suppliers, coba terapkan keputusan"*, `the-suppliers-list-follows-the-screen-rules`):
//
//   Pemasok  [Toko Melati]                                   [+ Tambah Pemasok]
//   Pemasok yang dikelola tim ini — …
//   [⌕ Cari pemasok, alamat, atau toko] [Semua gudang ⌄] [Semua jenis toko ⌄] [Terjual ⌄] [Siap ⌄]   Hapus filter
//                                ← the shared FilterBar; each figure opens its own panel of range pills
//   Pemasok ⇅   · Kontak   · Toko pemasok   · Terjual ⚠        · Siap ⚠          · [✎ Ubah] [🗑 Hapus]   ← A to Z first
//   PT Sumber Makmur   0812-…   [Shopee ×2]     1.240              155
//   Jl. Kopo 9, Bandung                          pesanan 8 Okt 2026  restok 2 Okt 2026   ← the last of each, under it
//                                            Per halaman [20 ⌄]  ‹ [1] ›          ← the growing pager
//
// The columns are Discover's, minus the team — the supplier and where it is, two lines; its stores as one badge per
// type (ChannelTypes, shared); its contact; and its figures (SupplierFigures, shared with Discover). On a phone a supplier
// is a block, and the sort is the Filter sheet's.

// THE ARCHIVE (a-supplier-and-its-store-can-be-archived — #568's accepted pictures 31 and 32): an *Arsip* outline button
// beside Tambah Pemasok (their icons alone on a phone — Produk's header) opens `/inventories/suppliers/archived`, a page of
// its own drawn as Produk's archive (the-archive-is-a-page-of-its-own):
//
//   ← Kembali ke Pemasok
//   Arsip Pemasok  [Toko Melati]
//   Pemasok yang diarsipkan — tidak muncul di daftar, Discover, maupun pilihan restok baru. …
//   [⌕ Cari pemasok, alamat, atau toko]                       ← the search ALONE
//   Pemasok · Kontak · Toko pemasok · Terjual · Siap · ⋯      ← this list's columns; no sort, no Tambah
//
// The row ⋯ on the live list gains *Arsipkan* after the rule, red, before Hapus — it confirms; an archived row's ⋯ is
// *Keluarkan dari Arsip* (no confirm — a toast) · ── · Hapus. The Arsip button and the archive are READS — every role that
// sees this list (⚠ my spec); Arsipkan, Keluarkan dari Arsip and Hapus only where the writes are (mayWrite). A row of the
// archive opens the supplier's page, whose Back returns here.
export const SUPPLIERS_ARCHIVE_PATH = "/inventories/suppliers/archived";

// The one column the list sorts by (SupplierSortKey).
const SORT_CODEC = nullableCodec(sortCodec(["name"] as const));

export function SuppliersPage({ archived = false }: { archived?: boolean }) {
  const { current } = useTeam();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const canManage = current?.teamType === TeamType.SELLING;
  // canManage also decides what the list READS (the filters, the figures); the writes need canWrite as well, and a role
  // the supplier writes take (canManageSuppliers — the CS reads the suppliers and keeps none, #159: the page offered it
  // New Supplier, Edit and Delete, which SupplierCreate / Update / Delete refuse it).
  const mayWrite = canManage && canWrite(current) && canManageSuppliers(current?.role);

  // THE FILTERS AND THE SORT LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a supplier,
  // opens the same narrowed list.
  const [q, setQ] = useUrlState("q", "", textCodec);
  const [channelType, setChannelType] = useUrlState("type", Marketplace.UNSPECIFIED, enumCodec(MARKETPLACES));
  // The warehouse the supplier's goods were received at — the suppliers its page lists it for, narrowed on the server
  // before the page (the-warehouse-filters-before-the-team); only the rows narrow, Terjual and Siap stay whole
  // (the-warehouse-filter-narrows-only-the-rows). 0n is any warehouse. The range pills narrow on the server too
  // (the-range-pills-are-a-fixed-set).
  const [warehouseId, setWarehouseId] = useUrlState("warehouse", 0n, idCodec);
  const [ranges, setRanges] = useUrlFigureRanges();
  // `null` = the list's own order, newest first — no heading stands for it.
  const [sort, setSort] = useUrlState<SortState<SupplierSortKey> | null>("sort", null, SORT_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<ManagedSupplier | null>(null);
  // The supplier whose Delete is being confirmed — the confirm is mounted once, beside the list, never inside a row.
  const [deleting, setDeleting] = useState<ManagedSupplier | null>(null);
  // Arsipkan's confirm and Keluarkan dari Arsip's write — shared with the supplier page's header (features/suppliers).
  const archive = useSupplierArchive();

  // Typed, then settled — a word is one request to the server, not one per key. Settled by the search box itself
  // (SettledSearch, #501): a word is one read, and a key draws the box alone, never this page.
  const term = q.trim();
  // The archive has the search alone — its other filters are not drawn, so they never narrow it.
  const typeOn = !archived && channelType !== Marketplace.UNSPECIFIED;
  const warehouseOn = !archived && warehouseId !== 0n;
  const rangesCount = archived ? 0 : rangesOn(ranges);
  const filtering = (q.trim() !== "" ? 1 : 0) + (warehouseOn ? 1 : 0) + (typeOn ? 1 : 0) + rangesCount;
  // What the rows on screen were asked with, which is what "nothing matches" is about.
  const narrowed = term !== "" || typeOn || warehouseOn || rangesCount > 0;

  const teamId = current?.teamId;

  // The range pills and the warehouse only for a selling team, which is the only one shown them.
  const query = useSuppliers({
    teamId,
    q: term,
    channelType: archived ? Marketplace.UNSPECIFIED : channelType,
    sort: archived ? null : sort,
    ranges: canManage && !archived ? ranges : undefined,
    warehouseId: canManage && !archived ? warehouseId : undefined,
    // The archive reads the archived ones; the live list sends no status, as it always has.
    status: archived ? SupplierStatus.ARCHIVED : undefined,
    page,
    pageSize,
  });
  const deleteSupplier = useDeleteSupplier();

  const suppliers = query.data?.suppliers ?? [];
  // Terjual and Siap, real (InventoryService.SupplierGoods) — every team's goods from each supplier on the page
  // (every-selling-team-sees-every-teams-figures). A supplier none of whose goods ever arrived reads a dash.
  const goods = useSupplierGoods(canManage ? teamId : undefined, suppliers.map((s) => s.id));
  const figuresOf = (supplier: ManagedSupplier) => goods.figures.get(supplier.id.toString()) ?? null;
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  // A filter or a sort is a new question, so it starts again at page one.
  function refilter(change: () => void) {
    change();
    setPage(1);
  }
  const sortBy = (next: SortState<SupplierSortKey> | null) => refilter(() => setSort(next));

  // `mutateAsync`, not `mutate`, because ConfirmDialog AWAITS its onConfirm to hold the button in its
  // loading state — a fire-and-forget `mutate` would resolve instantly and the dialog would close
  // while the delete was still in flight. mutateAsync REJECTS on failure, so the catch is not optional
  // here the way it would be with mutate's onError.
  async function remove(supplier: ManagedSupplier) {
    if (teamId === undefined) {
      return;
    }

    try {
      await deleteSupplier.mutateAsync({ teamId, supplierId: supplier.id });
      toaster.create({ type: "success", title: t("suppliers.deleted", { name: supplier.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("suppliers.deleteFailed"), description: rpcError(err) });
    }
  }

  // No current team means there is no scope to list against — the whole page is meaningless.
  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("suppliers.title")}</Heading>
        <Text color="fg.muted" data-testid="suppliers-no-team">
          {t("suppliers.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // A ROW'S ACTS ARE ITS MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208 — it moved
  // a-supplier-action-is-labelled's two labelled buttons off the row): a supplier has no status step, so the row keeps no
  // button. Ubah, then Hapus (risky: red, last, after a rule), each with its icon and its name, open from the row's ⋯ at
  // its right end (a right-click is the browser's own) and from the block's ⋯ on a phone. None for a role that may
  // not write — no menu, no ⋯.
  //
  //   ┌ Pemasok CV Cahaya Abadi ┐
  //   │ ✎ Ubah                  │
  //   │ ─────────────────────── │
  //   │ 🗑 Hapus                 │
  //   └─────────────────────────┘
  //
  // ARSIP: a live row's risky end gains Arsipkan (red, before Hapus — Produk's), and it confirms; an archived row's menu is
  // Keluarkan dari Arsip (no confirm — a toast) then Hapus:
  //
  //   live:  ✎ Ubah · ── · 🗃 Arsipkan · 🗑 Hapus          archived:  ↺ Keluarkan dari Arsip · ── · 🗑 Hapus
  function menuItems(supplier: ManagedSupplier): RowMenuItem[] {
    if (!mayWrite || teamId === undefined) return [];

    const remove: RowMenuItem = {
      id: "delete",
      label: t("suppliers.delete"),
      icon: Trash2,
      testId: `delete-supplier-${supplier.id}`,
      danger: true,
      onSelect: () => setDeleting(supplier),
    };

    if (archived) {
      return [
        {
          id: "unarchive",
          label: t("suppliers.archive.unarchiveAction"),
          icon: RotateCcw,
          testId: `unarchive-supplier-${supplier.id}`,
          onSelect: () => void archive.unarchive(supplier, teamId),
        },
        remove,
      ];
    }

    return [
      { id: "edit", label: t("suppliers.editAction"), icon: Pencil, testId: `edit-supplier-${supplier.id}`, onSelect: () => setEditing(supplier) },
      {
        id: "archive",
        label: t("suppliers.archive.action"),
        icon: Archive,
        testId: `archive-supplier-${supplier.id}`,
        danger: true,
        onSelect: () => archive.askArchive(supplier, teamId),
      },
      remove,
    ];
  }

  const menuTitle = (supplier: ManagedSupplier) => t("suppliers.rowMenuTitle", { name: supplier.name });

  const open = (supplier: ManagedSupplier) => navigate(`/inventories/suppliers/${supplier.id}`);
  const openArchive = () => navigate(SUPPLIERS_ARCHIVE_PATH);

  // Every filter back to its start — the strip's Clear and a no-match hint's, one function.
  const clearFilters = () =>
    refilter(() => {
      setQ("");
      setChannelType(Marketplace.UNSPECIFIED);
      setWarehouseId(0n);
      setRanges(NO_FIGURE_RANGES);
    });

  function list() {
    if (suppliers.length === 0 && !error) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — nothing matches: clear the filters; nothing yet: add one.
      return narrowed ? (
        <EmptyHint
          icon={SearchX}
          title={t("suppliers.none")}
          description={t("emptyHint.noMatch")}
          action={<Button variant="outline" colorPalette="gray" onClick={clearFilters}>
              {t("common.clearFilters")}
            </Button>}
          testId="suppliers-none-match"
        />
      ) : archived ? (
        // Nothing archived — nothing to do here, so no action.
        <EmptyHint icon={Archive} title={t("suppliers.archive.empty")} testId="suppliers-archive-empty" />
      ) : (
        <EmptyHint
          icon={Factory}
          title={t("suppliers.empty")}
          description={mayWrite ? t("suppliers.emptyHint") : undefined}
          action={mayWrite ? <SupplierFormDialog testId="open-create-supplier-empty" /> : undefined}
          testId="suppliers-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH SUPPLIER AS A BLOCK (`a-phone-reads-each-line-as-a-block`): the name at full width, then its
      // stores — never three clamped columns. The sort is the Filter sheet's. No contact and no address (owner:
      // *"suppliers mobil tidak perlu kontak dan alamat"*, `a-phone-supplier-is-its-name-and-stores`): the block is for
      // finding the supplier, and its page carries both.
      return (
        <Stack gap="2" data-testid="suppliers-table">
          {suppliers.map((supplier) => (
            <Stack
              key={supplier.id.toString()}
              data-testid={`supplier-row-${supplier.id}`}
              borderWidth="1px"
              borderRadius="md"
              p="3"
              gap="1.5"
              // The block lights up too — under a pointer, and while a thumb presses it, giving a little
              // (`motion-is-small-quick-and-shared`).
              {...PRESSABLE}
              onClick={() => open(supplier)}
            >
              {/* The name, and beside it the row's ⋯ — its menu as a bottom sheet (nothing for a role that may not write). */}
              <Flex align="start" gap="2">
                <Text fontWeight="bold" flex="1" minW="0">
                  {supplier.name}
                </Text>
                <RowMenuButton
                  title={menuTitle(supplier)}
                  items={menuItems(supplier)}
                  label={t("suppliers.table.actions")}
                  testId={`supplier-actions-${supplier.id}`}
                  menuTestId={`supplier-row-menu-${supplier.id}`}
                />
              </Flex>
              {/* A store-less supplier SAYS so, in words (owner: *"tidak ada toko tertaut tulis teks"*) — the line is
                  never skipped and never a bare dash. */}
              {supplier.channels.length > 0 ? (
                <ChannelTypes channels={supplier.channels} />
              ) : (
                <Text fontSize="sm" color="fg.muted" data-testid={`supplier-row-${supplier.id}-no-stores`}>
                  {t("suppliers.noStores")}
                </Text>
              )}
              {/* Its sales and its ready stock, a line each with the last time it moved. A supplier none of whose goods
                  ever arrived has nothing to count, so no lines. */}
              <SupplierFigureLines figures={figuresOf(supplier)} marks={NO_FIGURE_MARKS} testId={`supplier-row-${supplier.id}-figures`} />
            </Stack>
          ))}
        </Stack>
      );
    }

    return (
      <Table.Root size="sm" data-testid="suppliers-table">
        <Table.Header>
          <Table.Row>
            {/* THE SORT IS IN THE HEADING (`a-table-sorts-from-its-headings`) — the one the contract can order by, A to
                Z first. Its stores and contact would mean nothing in order. */}
            {archived ? (
              // The archive is not sorted — the newest archived first, as the server answers (picture 32).
              <Table.ColumnHeader>{t("suppliers.table.supplier")}</Table.ColumnHeader>
            ) : (
              <SortableHeader
                column="name"
                label={t("suppliers.table.supplier")}
                sort={sort}
                onSortChange={sortBy}
                firstDir="asc"
                testId="supplier-sort-name"
              />
            )}
            {/* The contact right of the supplier (owner: *"kontak di kanan pemasok"*, `the-contact-sits-right-of-the-supplier`)
                — who to call, read with the name, before its stores and figures. */}
            <Table.ColumnHeader>{t("suppliers.table.contact")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("suppliers.table.channels")}</Table.ColumnHeader>
            {/* SALES AND READY STOCK (`the-supplier-list-shows-sales-and-ready-stock`,
                `sales-are-all-time-with-their-last-dates`) — real since 2026-11-07, so no ⚠ marks. */}
            <SupplierFigureHeaders marks={NO_FIGURE_MARKS} />
            {mayWrite && <Table.ColumnHeader textAlign="end">{t("suppliers.table.actions")}</Table.ColumnHeader>}
          </Table.Row>
        </Table.Header>

        <Table.Body>
          {suppliers.map((supplier) => (
            <RowMenu key={supplier.id.toString()} title={menuTitle(supplier)} items={menuItems(supplier)} testId={`supplier-row-menu-${supplier.id}`}>
              <Table.Row data-testid={`supplier-row-${supplier.id}`} cursor="pointer" onClick={() => open(supplier)}>
                <Table.Cell>
                  {/* Two lines, one context: the supplier, and where it is — as on Discover. */}
                  <Stack gap="0">
                    <Text fontWeight="bold">{supplier.name}</Text>
                    <Text fontSize="xs" color="fg.muted" lineClamp={1}>
                      {supplier.address || "—"}
                    </Text>
                  </Stack>
                </Table.Cell>
                <Table.Cell whiteSpace="nowrap" data-testid={`supplier-contact-${supplier.id}`}>
                  {supplier.contact || "—"}
                </Table.Cell>
                <Table.Cell>
                  <ChannelTypes channels={supplier.channels} />
                </Table.Cell>
                <SupplierFigureCells figures={figuresOf(supplier)} id={supplier.id} testIdPrefix="supplier" />
                {mayWrite && (
                  <Table.Cell textAlign="end">
                    <RowMenuDots label={t("suppliers.table.actions")} testId={`supplier-actions-${supplier.id}`} />
                  </Table.Cell>
                )}
              </Table.Row>
            </RowMenu>
          ))}
        </Table.Body>
      </Table.Root>
    );
  }

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid={archived ? "suppliers-archive-page" : "suppliers-page"}>
      {/* The archive's way back, above its title — as Produk's archive has it. */}
      {archived && (
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="suppliers-archive-back" onClick={() => navigate("/inventories/suppliers")}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("supplierChannel.detail.back")}
        </Button>
      )}

      <Flex align="start" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
        {/* The title block takes a basis, so New Supplier wraps under it rather than squeezing it — on a desktop. On a
            phone New Supplier is its ＋ alone, on the title's row (a-phone-header-action-is-an-icon). */}
        <Stack gap="1" flex="1 1 16rem" minW="0">
          <HStack gap="card" wrap="wrap">
            <Heading size="md">{archived ? t("suppliers.archive.title") : t("suppliers.title")}</Heading>
            <Badge colorPalette="brand">{current.teamName || `Team #${current.teamId}`}</Badge>
          </HStack>
          <Text color="fg.muted" fontSize="sm">
            {archived ? t("suppliers.archive.lead") : t("suppliers.lead")}
          </Text>
        </Stack>
        {/* Arsip, then Tambah Pemasok — Produk's header: labelled on a desktop, their icons alone on a phone. Arsip is a
            read, for every role of a selling team; the archive has no action of its own. */}
        {!archived && (
          <HStack gap="1.5" flexShrink={0}>
            {canManage &&
              (isMobile ? (
                <IconButton
                  size="sm"
                  variant="outline"
                  colorPalette="gray"
                  aria-label={t("suppliers.archive.open")}
                  title={t("suppliers.archive.open")}
                  data-testid="open-archived-suppliers"
                  onClick={openArchive}
                >
                  <Icon as={Archive} boxSize="4" />
                </IconButton>
              ) : (
                <Button size="xs" variant="outline" data-testid="open-archived-suppliers" onClick={openArchive}>
                  <Icon as={Archive} boxSize="4" />
                  {t("suppliers.archive.open")}
                </Button>
              ))}
            {mayWrite && <SupplierFormDialog compact={isMobile} />}
          </HStack>
        )}
      </Flex>

      {!canManage && (
        <Text color="fg.muted" data-testid="suppliers-selling-only">
          {t("suppliers.sellingOnly")}
        </Text>
      )}

      {/* THE SHARED FILTER STRIP (`a-phone-filters-from-a-sheet`, `clear-filters-is-red-and-bold`) — the search stays in
          the row on a phone; the store type, and the sort, are in the sheet. */}
      <FilterBar
        testId="suppliers-filter"
        active={filtering > 0}
        count={filtering}
        onClear={clearFilters}
      >
        <SettledSearch
          word={q}
          onSearch={(word) => refilter(() => setQ(word))}
          placeholder={t("suppliers.search")}
          testId="supplier-search"
        />

        {/* THE WAREHOUSE, FIRST AFTER THE SEARCH — where Discover's sits, left of its team (owner: *"di suppliers juga
            sama"*, `the-warehouse-filters-before-the-team`); this list has no team picker, since it is one team's. A
            selling team's only. A pick is a new question, so it starts again at page one. */}
        {canManage && !archived && (
          <SupplierWarehouseFilter value={warehouseId} onChange={(id) => refilter(() => setWarehouseId(id))} />
        )}

        {/* "Which of ours sell on Shopee?" — seven types, static, a plain list. Empty = any type; its × clears it
            (every-filter-clears-from-its-own-x). */}
        {!archived && (
          <FilterField w="15rem" testId="suppliers-type-filter">
            <MarketplaceSelect
              clearable
              value={channelType}
              placeholder={t("suppliers.typeAll")}
              onChange={(m) => refilter(() => setChannelType(m))}
            />
          </FilterField>
        )}

        {/* Terjual and Siap as range pills, a panel each (`the-figure-filters-are-two-panels`) — a selling team's only: a
            warehouse team has no figures to narrow by. On a phone each stands in the sheet as a label over its pills. */}
        {canManage && !archived && <SupplierRangeFilters value={ranges} onChange={(next) => refilter(() => setRanges(next))} />}

        {isMobile && !archived && (
          <FilterField testId="suppliers-sort-field">
            <SupplierSortSelect value={sort} onChange={sortBy} />
          </FilterField>
        )}
      </FilterBar>

      {error && (
        <Text color="error.fg" data-testid="suppliers-error">
          {error}
        </Text>
      )}

      {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE, and the rows fade in over it (`motion-is-small-quick-and-shared`). Once —
          a refresh keeps the rows mounted, so nothing fades again. */}
      {loading ? (
        <ListSkeleton testId="suppliers-loading" />
      ) : (
        <Box animationStyle="swap">
          <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
        </Box>
      )}

      {/* THE PAGES GROW AS THEY ARE OPENED, as on the accounts list and the report. */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[term, channelType, sort ? `${sort.by}:${sort.dir}` : "", pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="suppliers-pager"
      />

      {/* DELETE confirms — a soft delete (a-deleted-supplier-is-kept-for-its-figures): gone from this list and every
          picker, kept for past restocks and the figures. Opened from a row's menu, mounted here. */}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(o) => {
            if (!o) setDeleting(null);
          }}
          title={t("suppliers.deleteSupplier")}
          message={t("suppliers.deleteConfirm", { name: deleting.name })}
          confirmLabel={t("suppliers.delete")}
          onConfirm={() => remove(deleting)}
        />
      )}

      {/* ARSIPKAN confirms (no team named — the team's own list); Keluarkan dari Arsip does not. Opened from a row's menu. */}
      {archive.dialog}

      {/* One edit dialog, driven by the row's Edit action. Keyed so it re-initialises per supplier. */}
      {editing && (
        <SupplierFormDialog
          key={editing.id.toString()}
          supplier={editing}
          open
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      )}
    </Stack>
  );
}
