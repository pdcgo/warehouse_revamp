import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Box, Button, Flex, Heading, Icon, Stack, Table, Text } from "@chakra-ui/react";
import { Boxes, Grid3x3, Package, PackageOpen, Pencil, Plus, SearchX, Trash2 } from "lucide-react";
import { rpcError } from "../../api/clients";
import type { Rack } from "../../gen/warehouse/inventory/v1/rack_pb";
import type { RackTotals } from "../../features/racks/adapt";
import { RackIdentityCard } from "../../features/racks/RackIdentityCard";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { canSetUpRacks } from "../../lib/roles";
import { useDeleteRack, useRackStat, useRacks } from "./queries";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FilterBar, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { HoldHint } from "../../components/chrome/HoldHint";
import { RowMenu, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { SearchMark } from "../../components/chrome/SearchMark";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { ROW_OPENS } from "../../lib/motion";
import { textCodec, useUrlState } from "../../lib/urlState";
import { RackFormDialog } from "./components/RackFormDialog";
import { RackPhoneBlock } from "./components/RackPhoneBlock";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// RacksPage lists the CURRENT team's racks (#129) — the physical places inside ONE warehouse, since
// a warehouse IS a team. Every RPC carries `current.teamId` in its body: the team is the scope, and
// a warehouse only ever sees its own racks.
//
// This is the registry — write down the shelves you have. A row opens the rack's detail page (#138),
// which is where the interesting question is answered: what is actually ON that shelf, and how much.
//
// The Racks menu shows for warehouse teams only, but the page is not gated here — root/admin reach
// the route directly and the server's policy is the real gate.
//
// ON THE SCREEN RULES (owner: *"sekarang inisiasi rack"*, the-racks-follow-the-screen-rules):
//
//   Rak                                                                   [+ Rak Baru]
//   Rak di gudang ini — kode yang tertempel di rak, dan apa isinya.
//   [Rak 3 ▦] [Terisi 2] [Kosong 1] [Stok di rak 34 pcs]
//   [⌕ Cari kode atau nama                                                 ×]
//   Kode     Nama             Deskripsi              Produk       Stok
//   A-01-1   Aisle A bawah    Dekat pintu bongkar         3         25   ⋯    ⋯: Ubah · ── · Hapus (red, off while filled)
//   B-02-1   Aisle B bawah    —                           0          0   ⋯
//                                                              [Kosong]
//                                                   ‹ [1] ›    ← the growing pager, always on screen
//
// On a phone the header's action is its icon, the search stays in the row, and each rack is a block: a tap opens it, a
// hold opens its acts.
export function RacksPage() {
  const { current } = useTeam();
  // WHO SETS RACKS UP — the warehouse's Owner and Admin (and Root, the Administrator); staff read the list and move goods
  // on a rack's page, and are offered no New Rack, no Edit and no Delete (placement.md given 9, the-accept-page-points-
  // to-the-racks-page: staff reach Racks and are refused the create there). Nothing either while the admin team monitors
  // the warehouse (the-admin-team-monitors-read-only).
  const setsUp = canWrite(current) && canSetUpRacks(current?.role);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();

  // THE SEARCH LIVES IN THE URL (a-lists-filters-live-in-the-url) — Back from a rack opens the same narrowed list.
  const [q, setQ] = useUrlState("q", "", textCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // The form, open on a new rack (`{}`) or on the rack being edited; null when shut.
  const [form, setForm] = useState<{ rack?: Rack } | null>(null);
  // The rack whose Delete is being confirmed — its confirm mounted once, beside the list, never inside a row.
  const [deleting, setDeleting] = useState<Rack | null>(null);

  const teamId = current?.teamId;
  // Typed, then settled — a word is one request to the server, not one per key. The search box settles it itself
  // (SettledSearch, #500), so a key draws the box alone, never this page.
  const term = q.trim();

  // The server already orders by code — the code is how a person reads the warehouse.
  const query = useRacks({ teamId, q: term, page, pageSize });
  // The figures over the whole list, as narrowed by the search — never the page's (the-rack-list-leads-with-its-figures).
  const stat = useRackStat({ teamId, q: term });
  const deleteRack = useDeleteRack();

  const racks = query.data?.racks ?? [];
  const stockTotals = query.data?.stockTotals ?? new Map<string, RackTotals>();
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const error = query.isError ? rpcError(query.error) : "";
  const filtering = q.trim() !== "";

  const totalsOf = (rack: Rack) => stockTotals.get(rack.id.toString());
  // An EMPTY rack — nothing on it. The one to put a delivery away into, and the only one that can be deleted.
  const isEmpty = (rack: Rack) => (totalsOf(rack)?.stockCount ?? 0n) === 0n;

  // THE FIGURES OVER THE LIST (owner: *"3, 4"*, the-rack-list-leads-with-its-figures) — how many racks, how many hold
  // something, how many are empty, and the pieces on them all. The racks are the list's own total; the other three are
  // RackStat's, summed on the server over EVERY rack the list matches, whatever page is open.
  const figures = stat.data;
  const figure = (n: number) => (loading ? "—" : String(n));
  const statFigure = (n: number | undefined) => (n === undefined ? "—" : String(n));
  // The rack's page, carrying this list — so its back returns here with the search (a-form-returns-where-it-was-opened).
  const open = (rack: Rack) => navigate(`/inventories/racks/${rack.id}`, { state: fromHere(location) });
  const search = (value: string) => {
    setPage(1);
    setQ(value);
  };

  // `mutateAsync`, not `mutate`, because ConfirmDialog AWAITS its onConfirm to hold the button in its
  // loading state — a fire-and-forget `mutate` would resolve instantly and the dialog would close
  // while the delete was still in flight. mutateAsync REJECTS on failure, so the catch is not optional
  // here the way it would be with mutate's onError.
  async function remove(rack: Rack) {
    if (teamId === undefined) {
      return;
    }

    try {
      await deleteRack.mutateAsync({ teamId, rackId: rack.id });
      toaster.create({ type: "success", title: t("racks.deleted", { code: rack.code }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("racks.deleteFailed"), description: rpcError(err) });
    }
  }

  // No current team means there is no warehouse to list against — the whole page is meaningless.
  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("racks.title")}</Heading>
        <Text color="fg.muted" data-testid="racks-no-team">
          {t("racks.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // KOSONG (an-empty-rack-says-so) — a rack holding nothing, in the plain tone: the one to put a delivery away into, and
  // the only one that can be deleted.
  function emptyBadge(rack: Rack) {
    return (
      <Badge colorPalette="gray" flexShrink={0} data-testid={`rack-empty-${rack.code}`}>
        {t("racks.emptyBadge")}
      </Badge>
    );
  }

  // A ROW'S ACTS ARE ITS MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208) — a rack has no
  // status step, so the row keeps no button: Edit, then Delete (risky: red, last, after a rule) open from the row's ⋯ (a
  // right-click is the browser's own), and on a phone from holding the block. None for staff, nor while the admin team
  // monitors the warehouse (`setsUp`) — no menu, no ⋯, no hold.
  //
  //   ┌ Rak A-01-2 ─────┐
  //   │ ✎ Ubah          │
  //   │ ─────────────── │
  //   │ 🗑 Hapus  Terisi │   off, and why, while the rack holds stock — the server refuses that delete
  //   └─────────────────┘
  function menuItems(rack: Rack): RowMenuItem[] {
    if (!setsUp) return [];

    return [
      { id: "edit", label: t("racks.editAction"), icon: Pencil, testId: `edit-rack-${rack.code}`, onSelect: () => setForm({ rack }) },
      {
        id: "delete",
        label: t("racks.delete"),
        icon: Trash2,
        testId: `delete-rack-${rack.code}`,
        danger: true,
        disabled: !isEmpty(rack),
        hint: isEmpty(rack) ? undefined : t("racks.stat.filled"),
        onSelect: () => setDeleting(rack),
      },
    ];
  }

  const menuTitle = (rack: Rack) => t("racks.rowMenuTitle", { code: rack.code });

  function list() {
    if (racks.length === 0 && !error) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — nothing matches: clear the search; none at all:
      // register the first. That hint is a write, so it goes with New Rack: staff are told only that there is none.
      return filtering ? (
        <EmptyHint
          icon={SearchX}
          title={t("racks.empty")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" onClick={() => search("")}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="racks-empty"
        />
      ) : (
        <EmptyHint
          icon={Grid3x3}
          title={t("racks.none")}
          description={setsUp ? t("racks.emptyHint") : undefined}
          action={
            setsUp ? (
              <Button colorPalette="brand" onClick={() => setForm({})}>
                <Icon as={Plus} boxSize="4" />
                {t("racks.form.newRack")}
              </Button>
            ) : undefined
          }
          testId="racks-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH RACK AS A BLOCK — a tap opens it, a hold opens its acts (RackPhoneBlock); a line over them says
      // so, for whoever has acts.
      return (
        <Stack gap="3" data-testid="racks-table">
          {setsUp && <HoldHint testId="racks-hold-hint" />}
          {racks.map((rack) => (
            <RackPhoneBlock
              key={rack.id.toString()}
              rack={rack}
              totals={totalsOf(rack)}
              term={term}
              menuTitle={menuTitle(rack)}
              items={menuItems(rack)}
              onOpen={() => open(rack)}
            />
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
              <Table.ColumnHeader>{t("racks.table.code")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("racks.table.name")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("racks.table.description")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("racks.table.products")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("racks.table.stock")}</Table.ColumnHeader>
              {/* No act on a row for whoever does not set racks up — and so no column for them. */}
              {setsUp && <Table.ColumnHeader w="1" aria-label={t("racks.table.actions")} />}
            </Table.Row>
          </Table.Header>

          <Table.Body>
            {racks.map((rack) => {
              const totals = totalsOf(rack);

              return (
                <RowMenu key={rack.id.toString()} title={menuTitle(rack)} items={menuItems(rack)} testId={`rack-row-menu-${rack.code}`}>
                  {/* It opens its rack, so it lights up under the pointer (a-row-that-opens-its-record-lights-up). */}
                  <Table.Row {...ROW_OPENS} data-testid={`rack-row-${rack.code}`} onClick={() => open(rack)}>
                    {/* The code is what is painted on the shelf, its name beside it in a column of its own — the two the
                        search reads, so the two it marks. */}
                    <Table.Cell fontWeight="bold" whiteSpace="nowrap">
                      <SearchMark text={rack.code} term={term} />
                    </Table.Cell>
                    <Table.Cell maxW="64">
                      {rack.name ? (
                        <Text lineClamp={2} title={rack.name}>
                          <SearchMark text={rack.name} term={term} />
                        </Text>
                      ) : (
                        <Text color="fg.muted">—</Text>
                      )}
                    </Table.Cell>
                    {/* At most two lines, cut, the whole on its hover (one-context-per-column-and-never-three-lines); none
                        is a dash, never a blank cell. */}
                    <Table.Cell color="fg.muted" maxW="md">
                      <Text lineClamp={2} title={rack.description || undefined}>
                        {rack.description || "—"}
                      </Text>
                    </Table.Cell>
                    {/* HOW MANY PRODUCTS, then the rack's STOCK COUNT, its products summed
                        (a-rack-shows-its-stock-count-for-now). Both shown at 0 too: an empty rack is the one that can be
                        deleted, and the one worth knowing about. */}
                    <Table.Cell textAlign="end" data-testid={`rack-products-${rack.code}`}>
                      {totals?.productCount ?? 0}
                    </Table.Cell>
                    {/* An empty rack says so under its 0, as a batch says Habis. */}
                    <Table.Cell textAlign="end">
                      <Stack gap="1" align="end">
                        <Text fontWeight="bold" data-testid={`rack-stock-${rack.code}`}>
                          {(totals?.stockCount ?? 0n).toString()}
                        </Text>
                        {isEmpty(rack) && emptyBadge(rack)}
                      </Stack>
                    </Table.Cell>
                    {setsUp && (
                      <Table.Cell textAlign="end">
                        <RowMenuDots label={t("racks.table.actions")} testId={`rack-actions-${rack.code}`} />
                      </Table.Cell>
                    )}
                  </Table.Row>
                </RowMenu>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="racks-page">
      {/* THE PAGE NAMES ITSELF (the-desktop-shell-has-no-top-bar), a line under it on what it is. No team badge: the
          switcher names the team. Rak Baru carries its icon — on a phone, its icon alone (a-phone-header-action-is-an-
          icon). */}
      <Flex align="flex-start" gap="card">
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("racks.title")}</Heading>
          <Text fontSize="sm" color="fg.muted">
            {/* On a phone one line (a-phone-subtitle-is-one-short-line). */}
            {t(isMobile ? "racks.subtitleShort" : "racks.subtitle")}
          </Text>
        </Stack>
        {/* Only who sets racks up — never staff, nor the admin team monitoring the warehouse (`setsUp`). */}
        {!setsUp ? null : isMobile ? (
          <CompactActions
            menuLabel={t("racks.table.actions")}
            actions={[
              {
                id: "new",
                label: t("racks.form.newRack"),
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
            {t("racks.form.newRack")}
          </Button>
        )}
      </Flex>

      {/* THE FIGURES OVER THE LIST, the order list's card strip (a-list-summary-is-the-order-lists-card-strip) — the
          racks lead; then filled, empty, and the pieces on them (the-rack-list-leads-with-its-figures). They describe
          the WHOLE list as it is narrowed — every page of it; a search narrows them too. */}
      <SummaryStrip testId="racks-summary">
        <SummaryCard
          emphasis
          large
          small={isMobile}
          icon={Grid3x3}
          label={t("racks.stat.racks")}
          value={figure(totalItems)}
          note={t("racks.stat.racksNote")}
          testId="racks-stat-racks"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={Package}
          label={t("racks.stat.filled")}
          value={statFigure(figures?.filled)}
          note={t("racks.stat.filledNote")}
          testId="racks-stat-filled"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={PackageOpen}
          label={t("racks.stat.empty")}
          value={statFigure(figures?.empty)}
          note={t("racks.stat.emptyNote")}
          testId="racks-stat-empty"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={Boxes}
          label={t("racks.stat.stock")}
          value={figures === undefined ? "—" : t("racks.stockCount", { count: figures.pieces })}
          note={t("racks.stat.stockNote")}
          testId="racks-stat-stock"
        />
      </SummaryStrip>

      {/* THE SHARED FILTER STRIP (a-phone-filters-from-a-sheet, clear-filters-is-red-and-bold, every-filter-clears-from-
          its-own-x) — the search ALONE, across the whole strip: its own × empties it, so there is no Reset beside it. On a
          phone it is the row. */}
      <FilterBar testId="racks-filter" active={filtering}>
        <SettledSearch word={q} onSearch={search} placeholder={t("racks.searchPlaceholder")} testId="rack-search" fill />
      </FilterBar>

      {error && (
        <Text color="error.fg" data-testid="racks-error">
          {error}
        </Text>
      )}

      {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE, and the rows fade in over it (motion-is-small-quick-and-shared). */}
      {loading ? (
        <ListSkeleton testId="racks-loading" />
      ) : (
        <Box animationStyle="swap">
          <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
        </Box>
      )}

      {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen (every-list-pages-with-the-growing-pager,
          the-pager-is-always-on-screen). */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[term, pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="racks-pager"
      />

      {/* DELETE confirms (destructive) — opened from a row's menu, mounted here beside the list. It names the rack by its
          card (an-act-names-its-record-and-its-status-move), and is a drawer on a phone. */}
      {deleting && (
        <ConfirmDialog
          open
          sheetOnPhone
          onOpenChange={(o) => {
            if (!o) setDeleting(null);
          }}
          title={t("racks.deleteRack")}
          confirmLabel={t("racks.delete")}
          onConfirm={() => remove(deleting)}
        >
          <RackIdentityCard rack={deleting} testId="rack-delete-identity" />
          <Text>{t("racks.deleteConfirm")}</Text>
        </ConfirmDialog>
      )}

      {/* One form, a new rack or the row being edited. Keyed so it opens fresh each time. */}
      {form && (
        <RackFormDialog
          key={form.rack?.id.toString() ?? "new"}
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
