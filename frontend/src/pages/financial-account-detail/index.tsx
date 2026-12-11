import { useState } from "react";
import { personName } from "../../lib/users";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useParams } from "react-router-dom";
import { Alert, Badge, Box, Flex, Heading, HStack, Link, Stack, Text } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { FilterBar, FilterField } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { DateRangePicker, type DateRange, ALL_DATES, isAllDates } from "../../components/datetime/DateRangePicker";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import {
  type FinancialAccountChangeType,
  FinancialAccountStatus,
} from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { AccountActions } from "../../features/financialAccount/AccountActions";
import { ProviderBadge } from "../../features/financialAccount/badges";
import { useAccountBalances, useAccountLogs, useFinancialAccount } from "../../features/financialAccount/queries";
import { CHANGE_TYPES, TYPE_KEY, accountName, isUnknown, withShopNames } from "../../features/financialAccount/vocab";
import { useShopOptions } from "../../features/shops/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useScopedPath } from "../../features/team/RootTeamScope";
import { useActors } from "../../features/users/queries";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { jakartaWindowOf } from "../../lib/jakartaDay";
import { canMoveAccountMoney, canTransferMoney } from "../../lib/roles";
import { dateRangeCodec, enumCodec, listCodec, useUrlState } from "../../lib/urlState";
import { AccountLogTable } from "./components/AccountLogTable";
import { AccountSummary } from "./components/AccountSummary";
import { ChangeTypeFilter } from "./components/ChangeTypeFilter";
import { ShopLinks } from "./components/ShopLinks";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const CHANGE_TYPES_CODEC = listCodec(enumCodec(CHANGE_TYPES));

// FinancialAccountDetailPage — one account: its balance, where its money comes from, and its statement
// (docs/business/financial_account).
//
// Mounted at /financial-accounts/:accountId. Accepted at design_accept (the-prototype-and-its-contract-are-accepted).
//
// The balance is warned while below zero (below-zero-is-warned-never-refused), and says when it was last
// checked against the bank. The statement is every row, newest first, each saying why it moved — the
// balance moves only with a row (the-accounts-are-one-ledger), so this page is the whole explanation of
// the number at its top.
//
// FOLLOWS THE SCREEN RULES (owner, `the-account-page-follows-the-screen-rules`): the figures are the order list's cards,
// the statement's filters the shared FilterBar (a sheet on a phone), its pages grow as they are opened; on a phone the
// header is the name and its menu with every action inside it, and each statement row is a block.
export function FinancialAccountDetailPage() {
  const { t } = useTranslation();
  const { current } = useTeam();
  const params = useParams();
  const isMobile = useIsMobile();
  const accountId = /^\d+$/.test(params.accountId ?? "") ? BigInt(params.accountId!) : 0n;

  // THE STATEMENT'S FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh opens the same statement.
  // Several at once — the contract's `change_types` is a list (`the-statement-filters-several-types`).
  const [changeTypes, setChangeTypes] = useUrlState<FinancialAccountChangeType[]>("types", [], CHANGE_TYPES_CODEC);
  const [range, setRange] = useUrlState<DateRange>("range", ALL_DATES, dateRangeCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const teamId = current?.teamId;
  const accountQuery = useFinancialAccount(teamId, accountId);
  const balances = useAccountBalances(teamId, accountId > 0n ? [accountId] : []);
  // The log's days are JAKARTA days (the-system-runs-on-jakarta-time, backlog #37) — never the viewer's midnight.
  const { from, to } = jakartaWindowOf(range);
  const logs = useAccountLogs({
    teamId,
    accountId,
    changeTypes,
    from,
    to,
    page,
    pageSize,
  });
  const shops = useShopOptions({ teamId: teamId ?? 0n });
  const actors = useActors([...new Set((logs.data?.logs ?? []).map((l) => l.actorId).filter((id) => id > 0n))]);
  const nameOf = (shopId: bigint) => shops.data?.find((s) => s.id === shopId)?.name;

  // THE TAB NAMES THE ACCOUNT (the-browser-tab-names-the-page-and-its-record) — its name exactly as the heading draws it
  // (accountName: an unknown account by its shop's name), once loaded; the section alone while it loads, with no team,
  // and when it fails or is not found — the branches below that draw no account.
  usePageTitle({ record: current && accountQuery.data ? accountName(accountQuery.data, nameOf) : undefined });

  if (!current || teamId === undefined) {
    return <Text color="fg.muted">{t("financialAccounts.selectTeam")}</Text>;
  }

  // The page's shape while the account loads, not a spinner on an empty page (motion-is-small-quick-and-shared).
  if (accountQuery.isPending) return <ListSkeleton heading testId="financial-account-loading" />;

  const account = accountQuery.data;
  if (!account) {
    return (
      <Stack gap="section">
        <BackLink />
        <Text color="fg.muted" data-testid="account-not-found">
          {accountQuery.isError ? rpcError(accountQuery.error) : t("financialAccounts.notFound")}
        </Text>
      </Stack>
    );
  }

  const id = account.id.toString();
  const b = balances.data?.get(id);
  const archived = account.status === FinancialAccountStatus.ARCHIVED;
  const unknown = isUnknown(account);
  const canMove = canWrite(current) && canMoveAccountMoney(current.role);
  const shopName = (shopId: bigint) => nameOf(shopId) ?? `#${shopId}`;
  const shopOf = (shopId: bigint) => shops.data?.find((s) => s.id === shopId);
  // An unknown account is named after its shop by id — shown by the shop's name.
  const shown = { ...account, name: accountName(account, nameOf) };
  const actorName = (actorId: bigint) => personName(actors.data?.get(actorId.toString()), `#${actorId}`);
  // A picked type and a bounded window — each is a filter Clear puts back.
  const filtering = [changeTypes.length > 0, !isAllDates(range)].filter(Boolean).length;

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="financial-account-page">
      <BackLink />

      {/* ON A PHONE THE HEADER IS THE NAME AND ITS MENU (`the-phone-header-is-one-row`) — every action folds into it, so
          the buttons no longer wrap onto a row of their own. A basis on the title block, so on a desktop the buttons
          wrap under it instead of squeezing it, as the accounts list's header learned. */}
      <Flex align="flex-start" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
        <Stack gap="1" flex="1 1 16rem" minW="0">
          <HStack gap="2" wrap="wrap">
            <Heading size="md" data-testid="account-name-heading">
              {shown.name}
            </Heading>
            <ProviderBadge provider={account.provider} />
            {archived && <Badge colorPalette="gray">{t("financialAccounts.archived")}</Badge>}
          </HStack>
          <Text fontSize="sm" color="fg.muted" data-testid="account-identity">
            {[t(TYPE_KEY[account.type]!), account.accountNumber, account.holderName].filter(Boolean).join(" · ")}
          </Text>
          {account.description && (
            <Text fontSize="sm" data-testid="account-description-text">
              {account.description}
            </Text>
          )}
        </Stack>
        {canMove && (
          <AccountActions
            teamId={teamId}
            account={shown}
            balance={b?.balance}
            shopNames={account.shopIds.map(shopName)}
            buttons={!isMobile}
            canTransfer={canTransferMoney(current.role)}
          />
        )}
      </Flex>

      {unknown && (
        <Alert.Root status="info" data-testid="account-unknown-explained">
          <Alert.Indicator />
          <Alert.Title>
            {t("financialAccounts.unknownExplained", { shops: account.shopIds.map(shopName).join(", ") || "—" })}
          </Alert.Title>
        </Alert.Root>
      )}

      {/* TOKO TERHUBUNG BESIDE THE CARDS (owner, `linked-shops-sit-beside-the-cards`) — two of the strip's columns, the
          row's free space put to use. Only where there are shops: a warehouse has none, so its accounts take no
          withdrawals. Decided by the team's SHOPS rather than its type, so a root team that runs shops keeps it. */}
      <AccountSummary
        balance={b?.balance}
        reconciledAt={b?.reconciledAt}
        unknown={unknown}
        beside={
          (shops.data?.length ?? 0) > 0 || account.shopIds.length > 0 ? (
            <ShopLinks
              teamId={teamId}
              account={shown}
              shopName={shopName}
              nameOf={nameOf}
              shopOf={shopOf}
              canSet={canMove && !archived && !unknown}
            />
          ) : undefined
        }
      />


      <Stack gap="field">
        <Heading size="sm">{t("financialAccounts.log.title")}</Heading>
        {/* THE SHARED FILTER STRIP (`a-phone-filters-from-a-sheet`, `clear-filters-is-red-and-bold`) — the type and the
            window, Clear while either is set, a bottom sheet on a phone. */}
        <FilterBar
          active={filtering > 0}
          count={filtering}
          testId="account-log-filters"
          onClear={() => {
            setChangeTypes([]);
            setRange(ALL_DATES);
            setPage(1);
          }}
        >
          {/* The date's height to start; four picks and "+N", wrapping rather than cut (`the-statement-filters-several-types`). */}
          <FilterField w="16rem">
            <ChangeTypeFilter
              value={changeTypes}
              onChange={(next) => {
                setChangeTypes(next);
                setPage(1);
              }}
            />
          </FilterField>
          <FilterField w="auto">
            <DateRangePicker
              value={range}
              onChange={(next) => {
                setRange(next);
                setPage(1);
              }}
              testId="account-log-range"
            />
          </FilterField>
        </FilterBar>

        {logs.isError && (
          <Text fontSize="sm" color="fg.error">
            {rpcError(logs.error)}
          </Text>
        )}

        {logs.isPending ? (
          <ListSkeleton rows={4} testId="account-log-loading" />
        ) : (
          <Box animationStyle="swap">
            <RefreshOverlay busy={logs.isFetching && !logs.isPending}>
              <AccountLogTable logs={logs.data?.logs ?? []} actorName={actorName} describe={(text) => withShopNames(text, nameOf)} />
            </RefreshOverlay>
          </Box>
        )}

        {/* THE PAGES GROW AS THEY ARE OPENED, as on the accounts list (`the-accounts-pager-grows-with-the-pages-opened`). */}
        <GrowingPager
          page={page}
          onPageChange={setPage}
          hasNext={logs.isPlaceholderData ? undefined : page * pageSize < (logs.data?.totalItems ?? 0)}
          resetKey={[changeTypes.join(","), from, to, pageSize].join("|")}
          pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={(n) => {
            setPageSize(n);
            setPage(1);
          }}
          testId="account-log-pager"
        />
      </Stack>
    </Stack>
  );
}

function BackLink() {
  const { t } = useTranslation();
  // The root team's pick rides the way back to its list (#177) — nothing elsewhere.
  const scoped = useScopedPath();

  return (
    <Link asChild fontSize="sm" color="fg.muted" data-testid="back-to-accounts">
      <RouterLink to={scoped("/financial-accounts")}>← {t("financialAccounts.title")}</RouterLink>
    </Link>
  );
}
