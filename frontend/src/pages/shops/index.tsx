import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Heading,
  Skeleton,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { Lock, LockOpen, Pencil, SearchX, Store, UserCog, Wallet } from "lucide-react";
import { rpcError } from "../../api/clients";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { Shop } from "../../gen/warehouse/selling/v1/selling_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { canSetShopAccount } from "../../features/financialAccount/shopAccount";
import { ShopAccountDialog } from "../../features/financialAccount/ShopAccountDialog";
import { idsOnceRead, useNamedPeople, useScreenPeople } from "../../features/users/queries";
import { useIsMobile } from "../../layouts/shell";
import { PRESSABLE } from "../../lib/motion";
import {
  boolCodec,
  enumCodec,
  idCodec,
  nullableCodec,
  oneOfCodec,
  optionalCodec,
  sortCodec,
  textCodec,
  useUrlState,
} from "../../lib/urlState";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { SortableHeader, type SortState } from "../../components/chrome/SortableHeader";
import { MarketplaceBadge } from "../../components/badges/MarketplaceBadge";
import { UserItem } from "../../components/entity/UserItem";
import { MARKETPLACES, MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { PersonFilterSelect } from "../../components/pickers/PersonFilterSelect";
import { type ShopSortKey, useReopenShop, useShopPrimaryIds, useShops } from "../../features/shops/queries";
import { ShopFormDialog } from "../../features/shops/ShopFormDialog";
import { PrimaryCsDialog } from "./components/PrimaryCsDialog";
import { ShopOptionsFilter } from "./components/ShopOptionsFilter";
import { ShopStatusTabs } from "./components/ShopStatusTabs";
import { CloseShopDialog } from "../../features/shops/CloseShopDialog";
import { ShopStatusBadge } from "../../features/shops/ShopStatusBadge";
import { StoreLinkIcon } from "../../features/shops/StoreLinkIcon";
import { SHOP_STATUS_FILTERS, type ShopStatusFilter, isShopClosed } from "../../features/shops/status";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// The two columns the contract orders by (ShopSortKey).
const SORT_CODEC = nullableCodec(sortCodec(["name", "code"] as const));

// The primary CS filter: absent = anybody, else that person. "No primary CS" is a filter of its own (`nocs`), so a 0
// here is no pick.
const PRIMARY_CODEC = optionalCodec<bigint>({
  encode: idCodec.encode,
  decode: (raw) => {
    const id = idCodec.decode(raw);
    return id !== undefined && id > 0n ? id : undefined;
  },
});

// The status tab's URL key: `open` (the default, left out), `closed`, `all` (open-and-closed-shops-are-tabs).
const STATUS_CODEC = oneOfCodec(SHOP_STATUS_FILTERS);

// ShopsPage lists the CURRENT selling TEAM's marketplace shops (#66). Every RPC carries `current.teamId` in its body —
// the team is the scope, and a team only ever sees its own shops.
//
// IT FOLLOWS THE SCREEN RULES (owner: *"untuk toko normalisasi dengan keputusan tampilanku sebelumnya"*,
// `the-shop-screens-follow-the-screen-rules`), the supplier list's shape:
//
//   Toko [Toko Melati]                                                    [＋ Toko Baru]
//   Etalase marketplace tempat tim ini berjualan …
//   Buka 3 · Ditutup 1 · Semua 4
//   [⌕ Cari nama atau kode ×] [Semua marketplace ▾] [Semua CS utama ▾] [⚙ Filter ⌄ → ☐ Belum ada CS utama]
//   Nama ↕         │ Kode ↕  │ Marketplace │ CS utama            │             [✎ Ubah] [🔒 Tutup] [⋯]
//   Melati Official │ MEL-SHP │ Shopee      │ (A) Ani Rahayu @ani │                     ⋯ → ⚙ Ganti CS Utama
//   Melati Store    │ MEL-TOK │ Tokopedia   │ Belum ada CS utama  │                     ⋯ → ⚙ Pilih CS Utama
//
// THE PRIMARY CS IS ITS OWN COLUMN, changed from the row's ⋯ (owner: *"kasih cs utamanya di bawah toko, dan ada aksi
// untuk mengubahnya"*, then *"jadi kolom saja karena masih luas juga, gantinya taruh di aksi"*, then *"pilih cs di
// ellipsis"*) — it is who an imported statement's rows with no order are counted for, and a shop with none cannot
// import. The person is UserItem — avatar, name, @username — as everywhere a person is drawn
// (the-primary-cs-reads-the-same-everywhere); "None" is a line of text in the warning role, not a badge.
//
// THE MARKETPLACE, THE PRIMARY CS AND "NO PRIMARY CS" (owner: *"filter mp, cs utama sama belum ada cs"*, then *"bedakan
// belum ada csnya"*) — each is held in the URL and SENT: ShopListFilter's `marketplace`, `primary_user_id` and
// `no_primary` narrow the whole set on the server (#16), so the count and the pages agree. "No primary CS" is its own
// tick, apart from the person; the two cannot both hold (the server refuses both), so setting one clears the other.
//
// The name and the code sort from their headings (the two the contract orders by); the whole row opens the shop; a phone
// reads each shop as a block; the first load is the list's shape; an empty list says what next; the pages grow.
//
// A SHOP IS CLOSED, NEVER DELETED (a-shop-is-closed-never-deleted, the-close-shop-prototype-is-accepted): the STATUS is
// a row of TABS between the header and the filters since open-and-closed-shops-are-tabs — Open (the default), Closed,
// All, held in the URL as `?status=`, each carrying how many shops it holds under the search and the filters (ShopList's
// own `status_counts`, beside the rows). The tab is not a filter: not in the filter count, and Clear keeps it. A
// *Closed · date* badge under a closed shop's name; Close (it confirms — CloseShopDialog) and Reopen (at once, not
// destructive) where Delete was — there is no delete. A closed row has no Edit (a-closed-shop-locks-all-but-its-grants)
// but keeps its primary CS action.
//
//   Open 3 · Closed 1 · All 4
//   [⌕ Search] [All marketplaces ▾] [Any primary CS ▾] [⚙ Filter]
//   Melati Official │ MEL-SHP │ Shopee │ Ani Rahayu │ [✎ Edit] [🔒 Close] [⋯]
//   Melati Store    │ MEL-TOK │ ...    │ ...        │          [🔓 Reopen] [⋯]     ← Closed / All
//   [🔒 Closed · 3 Nov 2026]
export function ShopsPage() {
  const { current } = useTeam();
  const writable = canWrite(current);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  // THE SEARCH AND THE SORT LIVE IN THE URL (a-lists-filters-live-in-the-url) — Back from a shop opens the same list.
  const [q, setQ] = useUrlState("q", "", textCodec);
  // `null` = the list's own order, newest first — no heading stands for it.
  const [sort, setSort] = useUrlState<SortState<ShopSortKey> | null>("sort", null, SORT_CODEC);
  // Held in the URL and sent as ShopListFilter's marketplace / primary_user_id / no_primary.
  const [marketplace, setMarketplace] = useUrlState("market", Marketplace.UNSPECIFIED, enumCodec(MARKETPLACES));
  const [primaryCsId, setPrimaryCsId] = useUrlState<bigint | undefined>("cs", undefined, PRIMARY_CODEC);
  const [noPrimaryOnly, setNoPrimaryOnly] = useUrlState("nocs", false, boolCodec);
  const [status, setStatus] = useUrlState<ShopStatusFilter>("status", "open", STATUS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<Shop | null>(null);
  const [choosingPrimary, setChoosingPrimary] = useState<Shop | null>(null);
  // The shop whose Close is being confirmed — the dialog is mounted once, beside the list, never inside a row.
  const [closing, setClosing] = useState<Shop | null>(null);
  // The shop whose withdrawal account is being set — the dialog is mounted once, beside the list.
  const [settingAccount, setSettingAccount] = useState<Shop | null>(null);

  // Typed, then settled — a word is one request, not one per key. Settled by the search box itself (SettledSearch,
  // #501): a word is one read, and a key draws the box alone, never this page.
  const term = q.trim();
  const teamId = current?.teamId;

  const query = useShops({
    teamId,
    q: term,
    marketplace,
    primaryUserId: primaryCsId,
    noPrimary: noPrimaryOnly,
    sort,
    status,
    page,
    pageSize,
  });
  const reopenShop = useReopenShop();

  const shops = query.data?.shops ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  // The CS filter's people — those who are a primary CS on one of this team's shops.
  const primaryIds = useShopPrimaryIds({ teamId });
  // THE PAGE'S PEOPLE, ONE UserByIDs (#133): the rows carry their primary CS as an id, the CS filter the team's; one read
  // of both names them, each picking its own (useScreenPeople).
  const primaries = useScreenPeople([
    idsOnceRead(primaryIds, (ids) => ids),
    idsOnceRead(query, (data) => data.shops.map((shop) => shop.primaryUserId)),
  ]);
  const primaryPeople = useNamedPeople(primaryIds.data, primaries, "byName");
  // The first rows wait for their people, so the rows, their CS and the CS filter's people arrive together — one read
  // names all three (a cell skeleton and a filter still loading under drawn rows otherwise).
  const loading = query.isPending || (!primaries.settled && primaries.byId === undefined);
  const error = query.isError ? rpcError(query.error) : "";

  // A search, a filter or a sort is a new question, so it starts again at page one.
  function refilter(change: () => void) {
    change();
    setPage(1);
  }
  const sortBy = (next: SortState<ShopSortKey> | null) => refilter(() => setSort(next));
  const clearFilters = () =>
    refilter(() => {
      setQ("");
      setMarketplace(Marketplace.UNSPECIFIED);
      setPrimaryCsId(undefined);
      setNoPrimaryOnly(false);
    });
  // The status tab is not a filter (open-and-closed-shops-are-tabs): it is not counted here, and Clear keeps it.
  const filterCount = [
    q.trim() !== "",
    marketplace !== Marketplace.UNSPECIFIED,
    primaryCsId !== undefined,
    noPrimaryOnly,
  ].filter(Boolean).length;

  // Reopen is not destructive (it gives selling back), so it runs at once. It is refused while an open shop
  // of the team holds the code, naming that shop (a-shop-code-is-unique-among-open-shops) — the toast says so.
  async function reopen(shop: Shop) {
    if (teamId === undefined) {
      return;
    }

    try {
      await reopenShop.mutateAsync({ teamId, shopId: shop.id });
      toaster.create({ type: "success", title: t("shops.reopen.done", { name: shop.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("shops.reopen.failed"), description: rpcError(err) });
    }
  }

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("shops.title")}</Heading>
        <Text color="fg.muted" data-testid="shops-no-team">
          {t("shops.selectTeam")}
        </Text>
      </Stack>
    );
  }

  const open = (shop: Shop) => navigate(`/shops/${shop.id}`);

  // A ROW'S ACTS ARE ITS MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208): a shop has no
  // step a team takes each day, so the row keeps no button. Edit and the primary CS (owner: *"pilih cs di ellipsis"*),
  // then — an open shop — Close, risky: red, last, after a rule; a closed shop is locked until it is reopened
  // (a-closed-shop-locks-all-but-its-grants), so no Edit, and Reopen in Close's place, not risky (it gives selling back,
  // so it runs at once). On a desktop they open from the row's ⋯ (a right-click is the browser's own), on a phone from
  // the block's ⋯ as a bottom sheet. No shop is ever deleted (a-shop-is-closed-never-deleted). None for a monitor.
  //
  //   ┌ Toko Melati Grosir ┐      ┌ Toko Melati Lama   ┐
  //   │ ✎ Ubah             │      │ 👤 Ganti CS Utama   │   a closed shop
  //   │ 👤 Ganti CS Utama   │      │ 🔓 Buka Lagi        │
  //   │ 👛 Atur Akun Toko      │   └────────────────────┘   (the owner and admin — canSetShopAccount)
  //   │ ────────────────── │
  //   │ 🔒 Tutup            │
  //   └────────────────────┘
  function menuItems(shop: Shop): RowMenuItem[] {
    if (!writable) return [];

    const none = shop.primaryUserId === 0n;
    const closed = isShopClosed(shop);
    const primary: RowMenuItem = {
      id: "primary",
      label: none ? t("shops.primary.choose") : t("shops.primary.change"),
      icon: UserCog,
      testId: `shop-primary-change-${shop.shopCode}`,
      onSelect: () => setChoosingPrimary(shop),
    };

    if (closed) {
      return [
        primary,
        { id: "reopen", label: t("shops.reopen.action"), icon: LockOpen, testId: `reopen-${shop.shopCode}`, onSelect: () => void reopen(shop) },
      ];
    }

    // THE WITHDRAWAL ACCOUNT, SET FROM THE SHOP'S SIDE (the-withdrawal-account-is-set-from-the-shop-side): for whoever
    // may already press the account page's *Arahkan* (canSetShopAccount), never on a closed shop — it takes no new link.
    const withdrawal: RowMenuItem[] = canSetShopAccount({ writable, role: current?.role }, closed)
      ? [
          {
            id: "withdrawal",
            label: t("shops.withdrawal.set"),
            icon: Wallet,
            testId: `shop-withdrawal-set-${shop.shopCode}`,
            onSelect: () => setSettingAccount(shop),
          },
        ]
      : [];

    return [
      { id: "edit", label: t("shops.editAction"), icon: Pencil, testId: `edit-${shop.shopCode}`, onSelect: () => setEditing(shop) },
      primary,
      ...withdrawal,
      { id: "close", label: t("shops.close.action"), icon: Lock, testId: `close-${shop.shopCode}`, danger: true, onSelect: () => setClosing(shop) },
    ];
  }

  const menuTitle = (shop: Shop) => t("shops.rowMenuTitle", { name: shop.name });

  function shopName(shop: Shop) {
    const title = (
      <Text fontWeight="bold" data-testid={`open-shop-${shop.shopCode}`}>
        {shop.name}
      </Text>
    );
    // The storefront's ↗ beside the name, only when the shop has a link (a-shop-has-an-optional-url) — it opens the store
    // in a new tab and never the row; the name keeps its own element, so it still reads the name alone.
    const name = !shop.url ? (
      title
    ) : (
      <HStack gap="1.5" align="center">
        {title}
        <StoreLinkIcon shop={shop} testId={`shop-url-${shop.shopCode}`} />
      </HStack>
    );
    // A closed shop's badge sits UNDER its name, so the badges line up down the page (a row's status sits under its
    // reference).
    if (!isShopClosed(shop)) {
      return name;
    }

    return (
      <Stack gap="1" align="start">
        {name}
        <ShopStatusBadge closedAtUnix={shop.closedAtUnix} testId={`shop-closed-${shop.shopCode}`} />
      </Stack>
    );
  }

  // The shop's primary CS, drawn as a person — UserItem's avatar, name and @username on two lines, as the users table,
  // the access panel and the Change Primary CS dialog draw one (the-primary-cs-reads-the-same-everywhere). A shop with
  // none says so in words, in the warning role, with no avatar — not a badge: it cannot import its statements until one
  // is chosen (the-primary-cs-is-a-flag-on-a-grant).
  function primaryCs(shop: Shop) {
    if (shop.primaryUserId === 0n) {
      return (
        <Text color="warning.fg" data-testid={`shop-no-primary-${shop.shopCode}`}>
          {t("shops.noPrimary")}
        </Text>
      );
    }

    const person = primaries.byId?.get(shop.primaryUserId.toString());
    if (person) {
      return <UserItem user={person} />;
    }

    // Still being named — the first read, or a new union read behind the kept answer.
    return !primaries.settled || primaries.kept ? <Skeleton h="3" w="20" /> : <Text>#{shop.primaryUserId.toString()}</Text>;
  }

  function list() {
    if (shops.length === 0 && !error) {
      // No closed shop yet is a fact about the team, not an empty team.
      if (status === "closed" && term === "") {
        return (
          <EmptyHint
            icon={Lock}
            title={t("shops.status.noneClosed")}
            description={t("shops.status.noneClosedHint")}
            testId="shops-none-closed"
          />
        );
      }

      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — nothing matches: clear the search; nothing yet: add one.
      return term !== "" ? (
        <EmptyHint
          icon={SearchX}
          title={t("shops.none")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" onClick={clearFilters}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="shops-none-match"
        />
      ) : (
        <EmptyHint
          icon={Store}
          title={t("shops.empty")}
          description={t("shops.emptyHint")}
          action={writable ? <ShopFormDialog triggerTestId="shops-empty-create" /> : undefined}
          testId="shops-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH SHOP AS A BLOCK (a-phone-reads-each-line-as-a-block) — the name at full width, its code and
      // marketplace, then its primary CS as a person (UserItem: avatar, name, @username); the block opens the shop, its
      // actions at its foot.
      return (
        <Stack gap="2" data-testid="shops-table">
          {shops.map((shop) => (
            <Stack
              key={shop.id.toString()}
              data-testid={`shop-row-${shop.shopCode}`}
              borderWidth="1px"
              borderRadius="md"
              p="3"
              gap="1.5"
              {...PRESSABLE}
              onClick={() => open(shop)}
            >
              {/* The name, and beside it the row's ⋯ — its menu as a bottom sheet. */}
              <Flex align="start" gap="2">
                <Box flex="1" minW="0">
                  {shopName(shop)}
                </Box>
                <RowMenuButton
                  title={menuTitle(shop)}
                  items={menuItems(shop)}
                  label={t("shops.table.actions")}
                  testId={`shop-actions-${shop.shopCode}`}
                  menuTestId={`shop-row-menu-${shop.shopCode}`}
                />
              </Flex>
              <HStack gap="2" fontSize="sm" color="fg.muted">
                <Text>{shop.shopCode}</Text>
                <MarketplaceBadge marketplace={shop.marketplace} />
              </HStack>
              {/* The person alone — no "CS utama ·" before it (owner: *"di mobile tidak perlu ada teks cs utama di sebelum
                  cs"*). */}
              <Box fontSize="sm" data-testid={`shop-primary-${shop.shopCode}`}>
                {primaryCs(shop)}
              </Box>
            </Stack>
          ))}
        </Stack>
      );
    }

    return (
      <Table.Root size="sm" data-testid="shops-table">
        <Table.Header>
          <Table.Row>
            {/* THE SORT IS IN THE HEADINGS (a-table-sorts-from-its-headings) — the two the contract can order by, A to Z
                first. */}
            <SortableHeader
              column="name"
              label={t("shops.table.name")}
              sort={sort}
              onSortChange={sortBy}
              firstDir="asc"
              testId="shop-sort-name"
            />
            <SortableHeader
              column="code"
              label={t("shops.table.code")}
              sort={sort}
              onSortChange={sortBy}
              firstDir="asc"
              testId="shop-sort-code"
            />
            <Table.ColumnHeader>{t("shops.table.marketplace")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("shops.table.primary")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("shops.table.actions")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>

        <Table.Body>
          {shops.map((shop) => (
            <RowMenu key={shop.id.toString()} title={menuTitle(shop)} items={menuItems(shop)} testId={`shop-row-menu-${shop.shopCode}`}>
              <Table.Row data-testid={`shop-row-${shop.shopCode}`} cursor="pointer" onClick={() => open(shop)}>
                <Table.Cell>{shopName(shop)}</Table.Cell>
                <Table.Cell whiteSpace="nowrap">{shop.shopCode}</Table.Cell>
                <Table.Cell>
                  <MarketplaceBadge marketplace={shop.marketplace} />
                </Table.Cell>
                <Table.Cell data-testid={`shop-primary-${shop.shopCode}`}>{primaryCs(shop)}</Table.Cell>
                {/* The row's ⋯ — its menu under it. */}
                <Table.Cell textAlign="end">
                  <RowMenuDots label={t("shops.table.actions")} testId={`shop-actions-${shop.shopCode}`} />
                </Table.Cell>
              </Table.Row>
            </RowMenu>
          ))}
        </Table.Body>
      </Table.Root>
    );
  }

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="shops-page">
      {/* THE TITLE AND THE SUBTITLE AS ONE BLOCK, New Shop on its row — the ＋ alone on a phone
          (a-phone-header-action-is-an-icon). */}
      <Flex align="start" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
        <Stack gap="1" flex="1 1 16rem" minW="0">
          <HStack gap="card" wrap="wrap">
            <Heading size="md">{t("shops.title")}</Heading>
            <Badge colorPalette="brand">{current.teamName || `Team #${current.teamId}`}</Badge>
          </HStack>
          <Text color="fg.muted" fontSize="sm">
            {t("shops.lead")}
          </Text>
        </Stack>
        {writable && <ShopFormDialog compact={isMobile} />}
      </Flex>

      {/* THE STATUS IS TABS between the header and the filters (open-and-closed-shops-are-tabs) — Open, Closed, All, each
          with its count under the search and the filters, the number landing with the rows. A tab change is a new
          question: page one again. Above the search on a phone too, scrolling sideways when it must. */}
      <ShopStatusTabs
        value={status}
        counts={loading ? undefined : query.data?.statusCounts}
        onSelect={(next) => refilter(() => setStatus(next))}
      />

      {/* THE SHARED FILTER STRIP (a-phone-filters-from-a-sheet) — the search, with its icon and its ×, then the
          marketplace and the primary CS, each with its own × (every-filter-clears-from-its-own-x); the sort is the
          headings'. */}
      <FilterBar testId="shops-filter" active={filterCount > 0} count={filterCount} onClear={clearFilters}>
        <SettledSearch
          word={q}
          onSearch={(word) => refilter(() => setQ(word))}
          placeholder={t("shops.searchPlaceholder")}
          testId="shop-search"
        />

        {/* A static, small set — a plain list, not a search. */}
        <FilterField w="15rem" testId="shops-marketplace-filter">
          <MarketplaceSelect
            clearable
            // Its own address — the New Shop form on this page picks a marketplace too.
            testId="shops-marketplace-select"
            value={marketplace}
            placeholder={t("shops.filter.marketplaceAll")}
            onChange={(m) => refilter(() => setMarketplace(m))}
          />
        </FilterField>

        {/* WHO HOLDS THE SHOP — the people who are a primary CS on this team's shops
            (a-who-filter-lists-the-people-on-its-rows). Picking one lifts "No primary CS". */}
        <FilterField w="15rem" testId="shops-primary-filter">
          <PersonFilterSelect
            people={primaryPeople}
            error={primaryIds.isError}
            value={primaryCsId}
            placeholder={t("shops.filter.primaryAll")}
            onChange={(id) =>
              refilter(() => {
                setPrimaryCsId(id);
                if (id !== undefined) setNoPrimaryOnly(false);
              })
            }
          />
        </FilterField>

        {/* THE SHOPS WITH NO PRIMARY CS — its own tick (owner: *"bedakan belum ada csnya"*), in the Filter panel
            (*"pakai panel untuk checkbox"*): the shops that cannot import. Ticking it lifts the person. */}
        <FilterField w="auto" testId="shops-no-primary-filter">
          <ShopOptionsFilter
            noPrimaryOnly={noPrimaryOnly}
            onNoPrimaryOnlyChange={(next) =>
              refilter(() => {
                setNoPrimaryOnly(next);
                if (next) setPrimaryCsId(undefined);
              })
            }
          />
        </FilterField>
      </FilterBar>

      {error && (
        <Text color="error.fg" data-testid="shops-error">
          {error}
        </Text>
      )}

      {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE, and the rows fade in over it — once; a refresh keeps them mounted
          (motion-is-small-quick-and-shared). */}
      {loading ? (
        <ListSkeleton testId="shops-loading" />
      ) : (
        <Box animationStyle="swap">
          <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
        </Box>
      )}

      {/* THE PAGES GROW AS THEY ARE OPENED (every-list-pages-with-the-growing-pager). */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[
          term,
          sort ? `${sort.by}:${sort.dir}` : "",
          marketplace,
          primaryCsId ?? "",
          noPrimaryOnly,
          pageSize,
          status,
        ].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="shops-pager"
      />

      {/* One edit dialog, driven by the row's Edit action. Keyed so it re-initialises per shop. */}
      {editing && (
        <ShopFormDialog
          key={editing.id.toString()}
          shop={editing}
          open
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      )}

      {/* CLOSE confirms and says what it does (destructive) — opened from a row's menu, mounted here beside the list. */}
      {closing && (
        <CloseShopDialog
          key={closing.id.toString()}
          teamId={teamId ?? 0n}
          shop={closing}
          open
          onOpenChange={(o) => {
            if (!o) setClosing(null);
          }}
        />
      )}

      {/* One primary-CS dialog, driven by the row's menu. Keyed so its pick starts from that shop. */}
      {choosingPrimary && (
        <PrimaryCsDialog
          key={choosingPrimary.id.toString()}
          shop={choosingPrimary}
          onClose={() => setChoosingPrimary(null)}
        />
      )}

      {/* One withdrawal-account dialog, driven by the row's menu — the same one the shop page's card opens. */}
      {settingAccount && teamId !== undefined && (
        <ShopAccountDialog
          key={settingAccount.id.toString()}
          teamId={teamId}
          shop={settingAccount}
          onClose={() => setSettingAccount(null)}
        />
      )}
    </Stack>
  );
}
