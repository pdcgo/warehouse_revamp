import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Flex, Heading, HStack, Span, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { CircleCheck, CircleX, ClipboardCheck, ClipboardList, List, type LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import { type OpnameSession, OpnameSessionStatus } from "../../gen/warehouse/inventory/v1/opname_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { SectionNav } from "../../components/chrome/SectionNav";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { OpnameDifferenceBadge, OpnamePlanBadge, OpnameScopeBadges, OpnameSessionStatusBadge } from "../../features/opname/OpnameBadges";
import { OpnameProgress } from "../../features/opname/OpnameProgress";
import { useActiveOpnameSession, useOpnameSessions } from "../../features/opname/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { ROW_OPENS } from "../../lib/motion";
import { canManageOpname } from "../../lib/roles";
import { oneOfCodec, useUrlState } from "../../lib/urlState";
import { personName } from "../../lib/users";
import { ActiveOpnameCard } from "./components/ActiveOpnameCard";
import { NewOpnameButton } from "./components/NewOpnameButton";
import { NewSessionDialog } from "./components/NewSessionDialog";
import { OpnamePhoneBlock } from "./components/OpnamePhoneBlock";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const TABS: { value: string; status: OpnameSessionStatus; labelKey: string; icon: LucideIcon }[] = [
  { value: "all", status: OpnameSessionStatus.UNSPECIFIED, labelKey: "opnameSession.tabs.all", icon: List },
  { value: "active", status: OpnameSessionStatus.ACTIVE, labelKey: "opnameSession.status.active", icon: ClipboardList },
  { value: "finish", status: OpnameSessionStatus.FINISH, labelKey: "opnameSession.status.finish", icon: CircleCheck },
  { value: "cancel", status: OpnameSessionStatus.CANCEL, labelKey: "opnameSession.status.cancel", icon: CircleX },
];
const STATUS_CODEC = oneOfCodec(TABS.map((item) => item.value));

// OpnameSessionsPage — A WAREHOUSE'S STOCK COUNTS (docs/business/inventory/opname.md). The admin plans a count here; staff
// come here to find the ONE active count and start counting (one-active-count-per-warehouse), so that count stands at the
// top, above the history, with its own Count button.
//
//   Stok Opname                                                                  [+ Opname Baru]
//   Hitung stok di tiap rak, lalu samakan catatan sistem dengan yang benar-benar ada.
//   ┌ Opname #15                                                           [Buka] [Hitung] ┐
//   │ [Semua rak] [3 rak] [5 produk]                                                       │
//   │ 3 / 6 baris ▓▓▓▓▓▓▓░░░░░░░                                                      50%  │
//   Semua · Aktif · Selesai · Dibatalkan
//         Rencana        Dihitung             Selisih       Status        Dibuat         Difinalisasi
//   #12   [Satu produk]  2 / 2 baris ▓▓▓▓     [1 selisih]   [Selesai]     6 Des 13:50    6 Des 18:50
//         [2 rak] [1 …]                                                   oleh Dewi      oleh Dewi
//                                                                  ‹ [1] ›
//
// On a phone the header's action is its icon, the statuses are pills, and each count is a block.
//
// Built on OpnameService (inventory_v1/opname_*.go, accepted 2026-11-02 — the-count-prototype-is-accepted). It replaced the
// one-rack count page; /inventories/opname redirects here.
export function OpnameSessionsPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  // The status lives in the URL (a-lists-filters-live-in-the-url) — Back from a count opens the same tab.
  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [creating, setCreating] = useState(false);

  const teamId = current?.teamId;
  const status = TABS.find((x) => x.value === tab)!.status;
  const manager = canManageOpname(current?.role);
  // `manager` also decides a READ (the watch page); starting and counting are writes, gated on canWrite as well.
  const writable = canWrite(current);

  const list = useOpnameSessions({ teamId, status, page, pageSize });
  const active = useActiveOpnameSession(teamId);

  if (!current || teamId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("opnameSession.title")}</Heading>
        <Text color="fg.muted">{t("opnameSession.selectTeam")}</Text>
      </Stack>
    );
  }

  const sessions = list.data?.sessions ?? [];
  const actors = list.data?.actors ?? new Map<string, PublicUser>();
  const nameOf = (id: bigint) => (id > 0n ? personName(actors.get(id.toString()), `#${id}`) : "");
  const error = list.isError ? rpcError(list.error) : active.isError ? rpcError(active.error) : "";
  const activeSession = active.data ?? null;
  const plans = manager && writable;

  const pickTab = (value: string) => {
    setTab(value);
    setPage(1);
  };
  // Each carries this list, so its back returns to the same tab (a-form-returns-where-it-was-opened).
  const toCount = (s: OpnameSession) => navigate(`/inventories/opname/sessions/${s.id}/count`, { state: fromHere(location) });
  const toDetail = (s: OpnameSession) => navigate(`/inventories/opname/sessions/${s.id}`, { state: fromHere(location) });
  // A manager opens the watch page; staff can only count, and only the active one.
  const opens = (s: OpnameSession) =>
    manager ? () => toDetail(s) : s.status === OpnameSessionStatus.ACTIVE ? () => toCount(s) : undefined;

  // When, and who under it — a dash until it happens.
  function whenCell(unix: bigint, userId: bigint, testId: string) {
    if (unix <= 0n) return <Span color="fg.muted">—</Span>;

    return (
      <Stack gap="0">
        <Span fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(unix)} data-testid={testId}>
          {formatUnixDateTimeShort(unix)}
        </Span>
        {userId > 0n && (
          <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`${testId}-by`}>
            {t("opnameSession.table.by", { name: nameOf(userId) })}
          </Span>
        )}
      </Stack>
    );
  }

  function rows() {
    if (sessions.length === 0 && !error) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — plan the first, for whoever plans them.
      return (
        <EmptyHint
          icon={ClipboardCheck}
          title={t(tab === "all" ? "opnameSession.empty" : "opnameSession.emptyTab")}
          description={tab === "all" && plans ? t("opnameSession.emptyHint") : undefined}
          testId="opname-sessions-empty"
        />
      );
    }

    if (isMobile) {
      return (
        <Stack gap="3" data-testid="opname-sessions-blocks">
          {sessions.map((s) => (
            <OpnamePhoneBlock key={s.id.toString()} session={s} by={nameOf(s.createdById)} showDifferences={manager} onOpen={opens(s)} />
          ))}
        </Stack>
      );
    }

    return (
      // The table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="opname-sessions-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader w="1" aria-label={t("opnameSession.table.session")} />
              <Table.ColumnHeader>{t("opnameSession.table.plan")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("opnameSession.table.progress")}</Table.ColumnHeader>
              {manager && <Table.ColumnHeader>{t("opnameSession.table.difference")}</Table.ColumnHeader>}
              <Table.ColumnHeader>{t("opnameSession.table.status")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("opnameSession.table.created")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("opnameSession.table.finalized")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {sessions.map((s) => {
              const open = opens(s);

              return (
                <Table.Row key={s.id.toString()} {...(open ? ROW_OPENS : {})} onClick={open} data-testid={`opname-session-row-${s.id}`}>
                  <Table.Cell fontWeight="bold" whiteSpace="nowrap">
                    #{s.id.toString()}
                  </Table.Cell>
                  <Table.Cell>
                    <Stack gap="1" align="start">
                      <OpnamePlanBadge plan={s.plan} />
                      <HStack gap="1">
                        <OpnameScopeBadges session={s} />
                      </HStack>
                    </Stack>
                  </Table.Cell>
                  <Table.Cell w="12rem">
                    <OpnameProgress counted={s.countedRowCount} rows={s.rowCount} testId={`opname-session-progress-${s.id}`} />
                  </Table.Cell>
                  {manager && (
                    <Table.Cell>
                      <OpnameDifferenceBadge session={s} />
                    </Table.Cell>
                  )}
                  <Table.Cell>
                    <OpnameSessionStatusBadge status={s.status} />
                  </Table.Cell>
                  <Table.Cell>{whenCell(s.createdAtUnix, s.createdById, `opname-session-when-${s.id}`)}</Table.Cell>
                  <Table.Cell>{whenCell(s.finalizedAtUnix, s.finalizedById, `opname-session-finalized-${s.id}`)}</Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="opname-sessions-page">
      <Flex align="flex-start" gap="card">
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md" data-testid="opname-sessions-heading">
            {t("opnameSession.title")}
          </Heading>
          <Text fontSize="sm" color="fg.muted">
            {/* On a phone one line (a-phone-subtitle-is-one-short-line). */}
            {t(isMobile ? "opnameSession.subtitleShort" : "opnameSession.subtitle")}
          </Text>
        </Stack>
        {plans && <NewOpnameButton phone={isMobile} waitsFor={activeSession?.id} onNew={() => setCreating(true)} />}
      </Flex>

      {activeSession && (
        <ActiveOpnameCard
          session={activeSession}
          phone={isMobile}
          onCount={writable ? () => toCount(activeSession) : undefined}
          onOpen={manager ? () => toDetail(activeSession) : undefined}
        />
      )}

      <Tabs.Root value={tab} onValueChange={(e) => pickTab(e.value)}>
        {isMobile ? (
          <SectionNav
            compact
            wrap
            select
            sections={TABS.map((item) => ({ key: item.value, label: t(item.labelKey), icon: item.icon }))}
            ariaLabel={t("opnameSession.table.status")}
            active={tab}
            onSelect={pickTab}
            testIdOf={(value) => `opname-tab-${value}`}
          />
        ) : (
          <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden">
            {TABS.map((item) => (
              <Tabs.Trigger key={item.value} value={item.value} flexShrink={0} data-testid={`opname-tab-${item.value}`}>
                {t(item.labelKey)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        )}

        <Tabs.Content value={tab}>
          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="opname-sessions-error">
                {error}
              </Text>
            )}

            {list.isPending ? (
              <ListSkeleton testId="opname-sessions-loading" />
            ) : (
              <Box animationStyle="swap">
                <RefreshOverlay busy={list.isFetching && !list.isPending}>{rows()}</RefreshOverlay>
              </Box>
            )}

            <GrowingPager
              page={page}
              onPageChange={setPage}
              hasNext={list.data?.hasNext}
              resetKey={`${tab}:${pageSize}`}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              testId="opname-sessions-pager"
            />
          </Stack>
        </Tabs.Content>
      </Tabs.Root>

      {manager && (
        <NewSessionDialog
          warehouseId={teamId}
          open={creating}
          onOpenChange={setCreating}
          onCreated={(id) => navigate(`/inventories/opname/sessions/${id}`, { state: fromHere(location) })}
        />
      )}
    </Stack>
  );
}
