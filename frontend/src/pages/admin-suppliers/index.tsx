import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Box, Button, Flex, HStack, Heading, Icon, Stack, Text } from "@chakra-ui/react";
import { Archive, ArrowLeft, Factory, Plus, SearchX } from "lucide-react";

import { rpcError } from "../../api/clients";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { useDiscoverSuppliers } from "../../features/suppliers/discover";
import { useSupplierGoods } from "../../features/suppliers/goods";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { SupplierStatus } from "../../gen/warehouse/supplier/v1/supplier_pb";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { managesEveryTeamsSuppliers } from "../../lib/roles";
import { idCodec, textCodec, useUrlState } from "../../lib/urlState";
import { ADMIN_SUPPLIERS_ARCHIVE_PATH, ADMIN_SUPPLIERS_PATH, adminSupplierPath } from "./paths";
import { type AdminSupplierRow, SupplierRows } from "./SupplierRows";
import { useAdminSupplierActions } from "./useAdminSupplierActions";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// THE ADMIN TEAM'S *PEMASOK* (the-admin-team-manages-every-teams-suppliers; built live on #568's accepted pictures 01–03,
// 12–15, 23 and 25 — the-admin-team-suppliers-prototype-is-accepted). The admin team's Owner and Admin — and the root
// team's Root and Administrator (managesEveryTeamsSuppliers) — manage EVERY selling team's suppliers from ONE list: the
// admin team's one write outside itself.
//
//   Pemasok                                                     [🗃 Arsip] [＋ Tambah Pemasok]
//   Pemasok setiap tim penjual — ubah, hapus, tambah, dan kelola tokonya.
//   [⌕ Cari pemasok, alamat, atau toko] [Semua tim ⌄]                          Hapus filter
//   Pemasok · Tim · Toko pemasok · Kontak · Deskripsi · Terjual · Siap · ⋯   ← Discover's columns, the ⋯ (SupplierRows)
//
// LIVE: SupplierList `EVERY_TEAM` sent with the CURRENT team (the admin team's own, or the root team — #569 opened the
// read to the admin team's roles), the list Discover reads, narrowed ON THE SERVER: the search (`q`, the supplier's name,
// address and contact and its live stores' names) and the selling team that keeps it (`owner_team_id`; TeamSelect
// SELLING, *Semua tim*), both in the URL (a-lists-filters-live-in-the-url). Terjual and Siap from
// InventoryService.SupplierGoods, one read for the page. Discover's warehouse, store-type and range filters are left out
// (the accept's *the list* row). The growing pager, as Discover's (every-list-pages-with-the-growing-pager).
//
// ARSIP (a-supplier-and-its-store-can-be-archived; the-archive-is-a-page-of-its-own — pictures 25, 26, 33, 34): *Arsip* —
// an outline button before Tambah Pemasok, both icons alone on a phone — opens `archived`, a page of its own: *← Kembali
// ke Pemasok* above *Arsip Pemasok* and its lead; the same search and team filter over the same read with
// `status = ARCHIVED`; each row's ⋯ *Keluarkan dari Arsip* · Hapus. No Tambah there.
//
//   ← Kembali ke Pemasok
//   Arsip Pemasok
//   Pemasok yang diarsipkan — …
//   [⌕ Cari …] [Semua tim ⌄]
//   Pemasok · Tim · Toko pemasok · Kontak · Deskripsi · Terjual · Siap · ⋯   ← ⋯: ↺ Keluarkan dari Arsip · ── · 🗑 Hapus
//
// The writes are offered to whoever manages every team's suppliers in a team they may write in; anybody else reaching the
// address reads the list with no ⋯ and no Tambah (the menu is UX, the server the boundary). A row opens the supplier's
// page with its keeping team in the address (paths.ts).
export function AdminSuppliersPage({ archived = false }: { archived?: boolean }) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [q, setQ] = useUrlState("q", "", textCodec);
  const [ownerTeamId, setOwnerTeamId] = useUrlState("team", 0n, idCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const actions = useAdminSupplierActions();

  const canManage = canWrite(current) && managesEveryTeamsSuppliers(current?.teamType, current?.role);
  const term = q.trim();
  const narrowed = term !== "" || ownerTeamId !== 0n;

  // A filter change is a new question, so it starts again at page one.
  function refilter(change: () => void) {
    change();
    setPage(1);
  }
  const clearFilters = () =>
    refilter(() => {
      setQ("");
      setOwnerTeamId(0n);
    });

  const query = useDiscoverSuppliers({
    teamId: current?.teamId,
    q: term,
    channelType: Marketplace.UNSPECIFIED,
    ownerTeamId,
    status: archived ? SupplierStatus.ARCHIVED : undefined,
    page,
    pageSize,
  });
  const found = query.data?.suppliers ?? [];
  // Terjual and Siap of every supplier on the page, in one read (every-selling-team-sees-every-teams-figures).
  const goods = useSupplierGoods(current?.teamId, found.map((s) => s.id));
  const suppliers: AdminSupplierRow[] = found.map((s) => ({ ...s, figures: goods.figures.get(s.id.toString()) ?? null }));
  const totalItems = query.data?.totalItems ?? 0;
  const error = query.isError ? rpcError(query.error) : "";

  const open = (s: AdminSupplierRow) => navigate(adminSupplierPath(s));
  const openArchive = () => navigate(ADMIN_SUPPLIERS_ARCHIVE_PATH);

  // Arsip and Tambah Pemasok — labelled on a desktop, their icons alone on a phone's title row
  // (a-phone-header-action-is-an-icon), as Produk's header. The archive has no actions of its own; Tambah is a write.
  const add = archived ? null : isMobile ? (
    <CompactActions
      menuLabel={t("suppliers.table.actions")}
      actions={[
        {
          id: "archive",
          label: t("suppliers.archive.open"),
          icon: Archive,
          testId: "admin-suppliers-open-archive",
          onClick: openArchive,
        },
        ...(canManage
          ? [
              {
                id: "create",
                label: t("suppliers.form.newSupplier"),
                icon: Plus,
                primary: true,
                testId: "admin-supplier-add",
                onClick: () => actions.openCreate(),
              },
            ]
          : []),
      ]}
    />
  ) : (
    <HStack gap="1.5" flexShrink={0}>
      <Button size="xs" variant="outline" data-testid="admin-suppliers-open-archive" onClick={openArchive}>
        <Icon as={Archive} boxSize="4" />
        {t("suppliers.archive.open")}
      </Button>
      {canManage && (
        <Button size="xs" colorPalette="brand" data-testid="admin-supplier-add" onClick={() => actions.openCreate()}>
          <Icon as={Plus} boxSize="4" />
          {t("suppliers.form.newSupplier")}
        </Button>
      )}
    </HStack>
  );

  function list() {
    if (error) {
      return (
        <Text color="error.fg" data-testid="admin-suppliers-error">
          {error}
        </Text>
      );
    }

    if (suppliers.length === 0) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint).
      return narrowed ? (
        <EmptyHint
          icon={SearchX}
          title={t("suppliers.none")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" onClick={clearFilters}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="admin-suppliers-none-match"
        />
      ) : (
        <EmptyHint
          icon={archived ? Archive : Factory}
          title={archived ? t("suppliers.archive.empty") : t("suppliers.discover.empty")}
          testId="admin-suppliers-empty"
        />
      );
    }

    return <SupplierRows suppliers={suppliers} menuItems={canManage ? actions.menuItems : undefined} onOpen={open} />;
  }

  return (
    <Stack gap="section" animationStyle="enter" data-testid={archived ? "admin-suppliers-archive-page" : "admin-suppliers-page"}>
      {/* The archive's way back, above its title — as Produk's archive has it. */}
      {archived && (
        <Button
          size="xs"
          variant="ghost"
          alignSelf="flex-start"
          data-testid="admin-suppliers-archive-back"
          onClick={() => navigate(ADMIN_SUPPLIERS_PATH)}
        >
          <Icon as={ArrowLeft} boxSize="4" />
          {t("suppliers.admin.back")}
        </Button>
      )}

      <Flex align="start" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
        <Stack gap="1" flex="1 1 16rem" minW="0">
          <Heading size="md">{archived ? t("suppliers.archive.title") : t("nav.suppliers")}</Heading>
          <Text color="fg.muted" fontSize="sm">
            {archived ? t("suppliers.archive.lead") : t("suppliers.admin.lead")}
          </Text>
        </Stack>
        {add}
      </Flex>

      <FilterBar
        testId="admin-suppliers-filter"
        active={narrowed}
        count={(term !== "" ? 1 : 0) + (ownerTeamId !== 0n ? 1 : 0)}
        onClear={clearFilters}
      >
        <SettledSearch
          word={q}
          onSearch={(word) => refilter(() => setQ(word))}
          placeholder={t("suppliers.discover.search")}
          testId="admin-suppliers-search"
        />
        {/* WHOSE SUPPLIERS — the team that keeps them; selling teams only, each read as its name alone
            (a-one-type-picker-shows-the-name-alone). Empty = every team. Narrowed on the server (`owner_team_id`). */}
        <FilterField w="15rem" testId="admin-suppliers-team-filter">
          <TeamSelect
            value={ownerTeamId}
            teamType={TeamType.SELLING}
            showType={false}
            placeholder={t("suppliers.admin.teamAll")}
            onChange={(id) => refilter(() => setOwnerTeamId(id))}
          />
        </FilterField>
      </FilterBar>

      {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE; the rows fade in over it (`motion-is-small-quick-and-shared`). */}
      {query.isPending ? (
        <ListSkeleton testId="admin-suppliers-loading" />
      ) : (
        <RefreshOverlay busy={query.isFetching && !query.isPending}>
          <Box animationStyle="swap">{list()}</Box>
        </RefreshOverlay>
      )}

      {/* every-list-pages-with-the-growing-pager — the pages opened so far, one click back to any of them. */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[term, ownerTeamId, pageSize, archived].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="admin-suppliers-pager"
      />

      {actions.dialogs}
    </Stack>
  );
}
