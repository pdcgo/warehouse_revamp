import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Icon,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { Archive, ArrowLeft, ChartColumn, Landmark, Plus, SearchX, TriangleAlert } from "lucide-react";

import { rpcError } from "../../api/clients";
import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { SortableHeader, type SortState } from "../../components/chrome/SortableHeader";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { FinancialAccountStatus, FinancialAccountType } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { AccountRowMenu } from "../../features/financialAccount/AccountActions";
import { AccountLinks } from "../../features/financialAccount/AccountLinks";
import { AccountFormDialog } from "../../features/financialAccount/AccountFormDialog";
import { BalanceText, ProviderBadge } from "../../features/financialAccount/badges";
import { useAccountBalances, useFinancialAccounts, useTypeTotals } from "../../features/financialAccount/queries";
import { TYPE_KEY, accountName, isUnknown } from "../../features/financialAccount/vocab";
import { useShopOptions } from "../../features/shops/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useScopedPath } from "../../features/team/RootTeamScope";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixRelative } from "../../lib/datetime";
import { canMoveAccountMoney, canTransferMoney } from "../../lib/roles";
import {
  boolCodec,
  enumCodec,
  idCodec,
  nullableCodec,
  optionalCodec,
  sortCodec,
  textCodec,
  useUrlState,
} from "../../lib/urlState";
import { AccountBlock } from "./components/AccountBlock";
import { AccountOptionsFilter } from "./components/AccountOptionsFilter";
import { type AccountSortKey, AccountSortSelect } from "./components/AccountSortSelect";
import { AccountTypeTabs } from "./components/AccountTypeTabs";
import { TypeTotals } from "./components/TypeTotals";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { CompactActions } from "../../components/chrome/CompactActions";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// The type tabs' types (AccountTypeTabs); none = every type.
const TYPE_CODEC = optionalCodec(
  enumCodec([
    FinancialAccountType.BANK_ACCOUNT,
    FinancialAccountType.WALLET,
    FinancialAccountType.CASH,
    FinancialAccountType.UNKNOWN,
  ]),
);
// The two headings the list sorts by (AccountSortKey).
const SORT_CODEC = nullableCodec(sortCodec<AccountSortKey>(["name", "provider"]));

// FinancialAccountsPage — what the team holds, and where (docs/business/financial_account).
//
// Mounted at /financial-accounts, under **Accounts** for every member of a selling or warehouse team.
// Accepted at design_accept (the-prototype-and-its-contract-are-accepted).
//
// The rules this screen carries:
//  - every member SEES the accounts and their balances; only admin and up gets New Account and the row
//    menu (seeing-is-team-wide-moving-is-admin-and-up);
//  - a balance below zero is WARNED — on the row and in the totals — never refused
//    (below-zero-is-warned-never-refused);
//  - an `unknown` account is warned "bank not named" — its own card, a badge on its row, and its type
//    tab finds them (a-shop-with-no-account-gets-an-unknown-one, an-unknown-account-is-filled-in-or-moved-in);
//  - NO BANNERS (owner, `the-accounts-page-has-no-banners`): each said again what a card and a row
//    already say, and took a row of the screen each to do it;
//  - every account says when it was last checked against its bank — a balance nobody checks is a number
//    nobody should trust (Reconcile);
//  - THE ARCHIVE IS ITS OWN VIEW (owner, `the-archive-is-its-own-view`): the Archive button beside New Account
//    turns this same screen into the archived list — no totals, the search, the shop and the type tabs — and
//    back. The server lists, counts and pages the archived alone (`archived_only`), and counts them per type
//    for the tabs (the Overview's `archived`);
//  - EVERY FILTER THE CONTRACT HAS, in the shared FilterBar (owner, `the-accounts-list-has-every-filter-the-contract-has`),
//    and the sort from the NAME and PROVIDER headings, A to Z first (`the-accounts-table-sorts-from-its-headings`).
export function FinancialAccountsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { current } = useTeam();
  // The root team's pick rides every link to the report and an account's page (#177) — nothing elsewhere.
  const scoped = useScopedPath();

  // `?view=archived` — the same route, so the back button returns to the active list.
  const [params, setParams] = useSearchParams();
  const archivedView = params.get("view") === "archived";

  // THE FILTERS, THE TYPE TAB AND THE SORT LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from an
  // account, opens the same narrowed list.
  const [q, setQ] = useUrlState("q", "", textCodec);
  const [type, setType] = useUrlState<FinancialAccountType | undefined>("type", undefined, TYPE_CODEC);
  const [shopId, setShopId] = useUrlState("shop", 0n, idCodec);
  const [operationalOnly, setOperationalOnly] = useUrlState("operational", false, boolCodec);
  const [sort, setSort] = useUrlState<SortState<AccountSortKey> | null>("sort", null, SORT_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [creating, setCreating] = useState(false);

  const teamId = current?.teamId;
  // The archive view is the same question asked of the archived ALONE — the server lists, counts and pages them
  // (the-archive-is-its-own-view). The operational filter has no say there: an archived account is never operational.
  const list = useFinancialAccounts({
    teamId,
    q,
    includeArchived: false,
    archivedOnly: archivedView,
    types: type === undefined ? [] : [type],
    shopId,
    operationalOnly: archivedView ? false : operationalOnly,
    sort,
    page,
    pageSize,
  });
  const accounts = list.data?.accounts ?? [];
  const totalItems = list.data?.totalItems ?? 0;
  const balances = useAccountBalances(teamId, accounts.map((a) => a.id));
  const totals = useTypeTotals(teamId);
  // The archive's tabs count the archived, from the server — the totals above count the active.
  const archivedTotals = useTypeTotals(archivedView ? teamId : undefined, { archived: true });
  const shops = useShopOptions({ teamId: teamId ?? 0n });
  // A phone has no headings to tap — the sort moves into the filter sheet. A JS breakpoint, never CSS.
  const isMobile = useIsMobile();

  if (!current || teamId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("financialAccounts.title")}</Heading>
        <Text color="fg.muted">{t("financialAccounts.selectTeam")}</Text>
      </Stack>
    );
  }

  // canWrite first: a monitor's role is the screen role, which alone would offer the Owner's writes.
  const canMove = canWrite(current) && canMoveAccountMoney(current.role);
  const shopOf = (id: bigint) => shops.data?.find((s) => s.id === id);
  const nameOf = (id: bigint) => shopOf(id)?.name;
  const shopName = (id: bigint) => nameOf(id) ?? `#${id}`;

  const error = [list, balances, totals, archivedTotals].find((query) => query.isError)?.error;

  // Every filter changes the question, so each goes back to page 1.
  const refilter = (apply: () => void) => {
    setPage(1);
    apply();
  };
  // The type is a TAB, not a filter (`the-accounts-type-is-a-tab-row`) — Clear leaves it where it is.
  const filtering = [q.trim() !== "", shopId > 0n, !archivedView && operationalOnly].filter(Boolean).length;
  const sortBy = (next: SortState<AccountSortKey> | null) => refilter(() => setSort(next));
  // Into the archive and back: the same screen, a new question — page 1, every type.
  //
  // ⚠ ONE NAVIGATION, AND ONLY ITS OWN KEYS. A push (so Back returns to the active list) that sets `view` and drops
  // `type`, keeping the other filters' keys — the type then follows the URL back to every type. A `setType` beside it
  // would be a second, `replace` navigation built from the URL before this one, and would undo it.
  const showArchived = (next: boolean) => {
    setParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next) params.set("view", "archived");
      else params.delete("view");
      params.delete("type");
      return params;
    });
    setPage(1);
  };

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="financial-accounts-page">
      {/* THE SUBTITLE SITS UNDER THE TITLE (owner, `the-accounts-subtitle-sits-under-the-title`) — one block,
          the actions beside it, instead of a section's gap between a title and the line that explains it.

          ⚠ A BASIS, NOT `flex="1"`. With a zero basis the title block never asked for room, so on a phone it shrank to
          40px — the subtitle one word a line, 399px tall — while the actions stayed on its row, Laporan over the title.
          At 16rem it wraps the actions onto a row of their own under it, and on a desktop still takes the free space. */}
      <Flex align="flex-start" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
        <Stack gap="1" flex="1 1 16rem" minW="0">
          <HStack gap="2" wrap="wrap">
            <Heading size="md" data-testid="financial-accounts-heading">
              {t(archivedView ? "financialAccounts.archivedView.title" : "financialAccounts.title")}
            </Heading>
            <Badge colorPalette="brand">{current.teamName}</Badge>
          </HStack>
          <Text fontSize="sm" color="fg.muted" data-testid="financial-accounts-subtitle">
            {t(archivedView ? "financialAccounts.archivedView.subtitle" : "financialAccounts.subtitle")}
          </Text>
        </Stack>
        {/* ON A PHONE THE ACTIONS ARE ICONS, AND PAST TWO THEY FOLD INTO ⋯ (a-phone-header-action-is-an-icon) — labelled
            buttons wrapped onto rows of their own. The desktop keeps its labelled buttons. */}
        {isMobile ? (
          <CompactActions
            menuLabel={t("common.actions")}
            menuTestId="financial-accounts-actions"
            actions={
              archivedView
                ? [{ id: "back", label: t("financialAccounts.archivedView.back"), icon: ArrowLeft, testId: "back-to-active-accounts", onClick: () => showArchived(false) }]
                : [
                    { id: "report", label: t("financialAccounts.openReport"), icon: ChartColumn, testId: "open-account-report", onClick: () => navigate(scoped("/financial-accounts/report")) },
                    { id: "archive", label: t("financialAccounts.archivedView.open"), icon: Archive, testId: "open-archived-accounts", onClick: () => showArchived(true) },
                    canMove && { id: "create", label: t("financialAccounts.newAccount"), icon: Plus, primary: true, testId: "open-create-account", onClick: () => setCreating(true) },
                  ]
            }
          />
        ) : (
        <HStack gap="2" wrap="wrap">
          {archivedView ? (
            <Button size="xs" variant="outline" data-testid="back-to-active-accounts" onClick={() => showArchived(false)}>
              <Icon as={ArrowLeft} boxSize="4" />
              {t("financialAccounts.archivedView.back")}
            </Button>
          ) : (
            <>
              {/* ⚠ `openReport`, NOT `report`: `financialAccounts.report` is the report page's whole namespace, an
                  object — i18next renders "returned an object instead of string" where the word should be. */}
              <Button size="xs" variant="outline" data-testid="open-account-report" onClick={() => navigate(scoped("/financial-accounts/report"))}>
                <Icon as={ChartColumn} boxSize="4" />
                {t("financialAccounts.openReport")}
              </Button>
              {/* The archive, one row with New Account (owner) — the same screen, archived only. */}
              <Button size="xs" variant="outline" data-testid="open-archived-accounts" onClick={() => showArchived(true)}>
                <Icon as={Archive} boxSize="4" />
                {t("financialAccounts.archivedView.open")}
              </Button>
              {canMove && (
                <Button size="xs" colorPalette="brand" data-testid="open-create-account" onClick={() => setCreating(true)}>
                  <Icon as={Plus} boxSize="4" />
                  {t("financialAccounts.newAccount")}
                </Button>
              )}
            </>
          )}
        </HStack>
        )}
      </Flex>

      {/* No totals in the archive — every archived account holds zero. */}
      {!archivedView && <TypeTotals totals={totals.data} highlight={type} />}

      {/* EVERY FILTER THE CONTRACT HAS (owner, `the-accounts-list-has-every-filter-the-contract-has`), in the
          shared FilterBar — the search in the row, the rest in a sheet on a phone. */}
      <FilterBar
        active={filtering > 0}
        count={filtering}
        testId="account-filters"
        onClear={() =>
          refilter(() => {
            setQ("");
            setShopId(0n);
            setOperationalOnly(false);
          })
        }
      >
        <FilterSearch
          value={q}
          onChange={(next) => refilter(() => setQ(next))}
          placeholder={t("financialAccounts.searchPlaceholder")}
          testId="account-search"
        />

        {/* The account THIS SHOP withdraws into — a shop names one (a-shop-has-one-account), so it answers
            with at most one row. Only where the team runs shops: a warehouse has none. */}
        {(shops.data?.length ?? 0) > 0 && (
          <FilterField testId="account-shop-filter">
            <ShopSelect
              // Closed shops too, after the open ones, badged (report-filters-offer-closed-shops): an account keeps the
              // links its closed shop made (a-closed-shop-takes-no-new-account-link).
              asFilter
              teamId={teamId}
              value={shopId > 0n ? shopId : undefined}
              placeholder={t("financialAccounts.allShops")}
              onChange={(next) => refilter(() => setShopId(next))}
            />
          </FilterField>
        )}

        {/* The Filter panel — Operational only, the active list's (`operational-and-archived-share-one-filter-panel`). */}
        {!archivedView && (
          <FilterField w="auto">
            <AccountOptionsFilter
              operationalOnly={operationalOnly}
              onOperationalOnlyChange={(next) => refilter(() => setOperationalOnly(next))}
            />
          </FilterField>
        )}

        {isMobile && (
          <FilterField testId="account-sort-field">
            <AccountSortSelect value={sort} onChange={sortBy} />
          </FilterField>
        )}
      </FilterBar>

      {/* THE TYPE IS A TAB ROW (owner, `the-accounts-type-is-a-tab-row`) — right over the table it narrows, the
          picked type's card lighting up in the strip above. */}
      <AccountTypeTabs
        value={type}
        onChange={(next) => refilter(() => setType(next))}
        totals={archivedView ? archivedTotals.data : totals.data}
      />

      {error && (
        <Text color="fg.error" data-testid="financial-accounts-error">
          {rpcError(error)}
        </Text>
      )}

      {/* The first load shows the list's shape; the rows fade in over it, once (motion-is-small-quick-and-shared). */}
      {list.isPending ? (
        <ListSkeleton testId="financial-accounts-loading" />
      ) : (
        <Box animationStyle="swap">
        <RefreshOverlay busy={list.isFetching && !list.isPending}>
          {/* A PHONE READS EACH ACCOUNT AS A BLOCK (`a-phone-reads-each-line-as-a-block`) — the table was 929px in a
              318px screen, the balance and the actions off to the right, its headings over nothing. The sort is the
              Filter sheet's select there. */}
          {isMobile ? (
            <Stack gap="0" data-testid="financial-accounts-table">
              {accounts.map((account) => {
                const b = balances.data?.get(account.id.toString());

                return (
                  <AccountBlock
                    key={account.id.toString()}
                    account={{ ...account, name: accountName(account, nameOf) }}
                    balance={b?.balance}
                    reconciledAt={b?.reconciledAt}
                    teamId={teamId}
                    canMove={canMove}
                    canTransfer={canTransferMoney(current.role)}
                    shopNames={account.shopIds.map(shopName)}
                    shopOf={shopOf}
                    onOpen={() => navigate(scoped(`/financial-accounts/${account.id}`))}
                  />
                );
              })}
            </Stack>
          ) : (
            <Table.ScrollArea>
              <Table.Root size="sm" data-testid="financial-accounts-table">
                <Table.Header>
                  <Table.Row>
                    {/* THE SORT IS IN THE HEADINGS (owner, `the-accounts-table-sorts-from-its-headings`) — the two the
                        contract can order by, A to Z first. Balance and last checked come from another RPC, so the
                        server cannot sort a page by them; the rest would mean nothing in order. */}
                    <SortableHeader
                      column="name"
                      label={t("financialAccounts.col.account")}
                      sort={sort}
                      onSortChange={sortBy}
                      firstDir="asc"
                      testId="account-sort-name"
                    />
                    <SortableHeader
                      column="provider"
                      label={t("financialAccounts.col.provider")}
                      sort={sort}
                      onSortChange={sortBy}
                      firstDir="asc"
                      testId="account-sort-provider"
                    />
                    <Table.ColumnHeader textAlign="end">{t("financialAccounts.col.balance")}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t("financialAccounts.col.lastChecked")}</Table.ColumnHeader>
                    <Table.ColumnHeader>{t("financialAccounts.col.linkedTo")}</Table.ColumnHeader>
                    {canMove && <Table.ColumnHeader textAlign="end">{t("financialAccounts.col.actions")}</Table.ColumnHeader>}
                  </Table.Row>
                </Table.Header>

                <Table.Body>
                  {accounts.map((account) => {
                    const id = account.id.toString();
                    const b = balances.data?.get(id);
                    const archived = account.status === FinancialAccountStatus.ARCHIVED;
                    const unknown = isUnknown(account);
                    // An unknown account is shown by its shop's name (`the-unknown-account-reads-lainnya`).
                    const shown = { ...account, name: accountName(account, nameOf) };

                    // The row, given its last cell: the frequent pair as buttons and the ⋯ with the rest
                    // (`AccountRowMenu`, #216 — a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
                    const row = (actions?: ReactNode) => (
                      <Table.Row
                        key={id}
                        cursor="pointer"
                        data-testid={`account-row-${id}`}
                        onClick={() => navigate(scoped(`/financial-accounts/${id}`))}
                      >
                        <Table.Cell>
                          <Stack gap="0">
                            <HStack gap="2">
                              <Text fontWeight="medium" color={archived ? "fg.muted" : undefined}>
                                {shown.name}
                              </Text>
                              {archived && (
                                <Badge colorPalette="gray" data-testid={`account-archived-${id}`}>
                                  {t("financialAccounts.archived")}
                                </Badge>
                              )}
                            </HStack>
                            {/* AN UNKNOWN ACCOUNT SAYS WHAT IS LEFT TO DO, where the holder would be (owner,
                                `the-unknown-row-warns-and-sets-from-the-menu`) — the type there only repeated the
                                provider badge. Not mandatory, but every later withdrawal lands here until it is set,
                                and reconciling the real bank first counts the money twice. */}
                            {/* Only where a shop's withdrawals land — a Lainnya account a person opened holds none. */}
                            {unknown && account.shopIds.length > 0 ? (
                              <HStack gap="1" color="fg.warning" data-testid={`account-not-set-${id}`}>
                                <Icon as={TriangleAlert} boxSize="3" />
                                <Text fontSize="xs">{t("financialAccounts.accountNotSet")}</Text>
                              </HStack>
                            ) : (
                              <Text fontSize="xs" color="fg.muted">
                                {account.holderName || t(TYPE_KEY[account.type]!)}
                              </Text>
                            )}
                          </Stack>
                        </Table.Cell>
                        {/* THE PROVIDER AND ITS NUMBER, ONE CELL (owner, `the-provider-cell-carries-the-number`) — the
                            badge first, because the column sorts by it; the number quiet under it. A cash box or an
                            unknown account has no number, and the cell is the badge alone. */}
                        <Table.Cell>
                          <Stack gap="0.5" align="flex-start">
                            <ProviderBadge provider={account.provider} />
                            {account.accountNumber && (
                              <Text fontFamily="mono" fontSize="xs" color="fg.muted" data-testid={`account-number-${id}`}>
                                {account.accountNumber}
                              </Text>
                            )}
                          </Stack>
                        </Table.Cell>
                        <Table.Cell textAlign="end">
                          {/* WHAT THE BANNER USED TO SAY, under the figure it is about (owner,
                              `a-balance-below-zero-says-to-check-the-bank`) — the ⚠ on that line, not beside the number. */}
                          <BalanceText balance={b?.balance} testId={`account-balance-${id}`} hint={t("financialAccounts.belowZeroHint")} bold />
                        </Table.Cell>
                        <Table.Cell>
                          <Text
                            fontSize="sm"
                            color={b?.reconciledAt ? undefined : "fg.muted"}
                            data-testid={`account-checked-${id}`}
                          >
                            {unknown
                              ? "—"
                              : b?.reconciledAt
                                ? formatUnixRelative(b.reconciledAt.seconds)
                                : t("financialAccounts.neverChecked")}
                          </Text>
                        </Table.Cell>
                        <Table.Cell>
                          <AccountLinks account={shown} shopOf={shopOf} />
                        </Table.Cell>
                        {canMove && <Table.Cell textAlign="end">{actions}</Table.Cell>}
                      </Table.Row>
                    );

                    // A monitor's row only reads: no Aksi column, no buttons, no ⋯.
                    if (!canMove) return row();

                    return (
                      <AccountRowMenu
                        key={id}
                        teamId={teamId}
                        account={shown}
                        balance={b?.balance}
                        shopNames={account.shopIds.map(shopName)}
                        canTransfer={canTransferMoney(current.role)}
                      >
                        {row}
                      </AccountRowMenu>
                    );
                  })}
                </Table.Body>
              </Table.Root>
            </Table.ScrollArea>
          )}
        </RefreshOverlay>
        </Box>
      )}

      {!list.isPending && accounts.length === 0 && !error && (
        // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint).
        <EmptyHint
          icon={q ? SearchX : Landmark}
          title={q ? t("financialAccounts.emptySearch") : t("financialAccounts.empty")}
          description={q ? t("emptyHint.noMatch") : t("financialAccounts.emptyHint")}
          testId="financial-accounts-empty"
        />
      )}

      {/* THE PAGES GROW AS THEY ARE OPENED (owner, `the-accounts-pager-grows-with-the-pages-opened`) — every page
          opened keeps its number until the screen is left; a new filter, tab, sort or page size starts over. This
          contract has a total, so "is there a next" is exact; while the next page loads it is not known yet. */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={archivedView ? page * pageSize < totalItems : list.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[archivedView, q, shopId, operationalOnly, type, sort?.by, sort?.dir, pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="account-pager"
      />

      {creating && <AccountFormDialog teamId={teamId} open onOpenChange={(o) => !o && setCreating(false)} />}
    </Stack>
  );
}
