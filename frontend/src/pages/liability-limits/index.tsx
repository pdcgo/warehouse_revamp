import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, Heading, Icon, Progress, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { Gauge, Pencil, Plus, Trash2 } from "lucide-react";
import { create } from "@bufbuild/protobuf";

import { rpcError } from "../../api/clients";
import { LiabilityTermsSchema, type LiabilityTerms } from "../../gen/warehouse/liability/v1/liability_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { ChangeLogPanel } from "../../features/liability/ChangeLogPanel";
import { creditWarning, limitStateOf } from "../../features/liability/CreditMeter";
import { useDeleteTerms, useLiabilityPositions, useLiabilityTerms } from "../../features/liability/queries";
import { TermsEditDialog } from "../../features/liability/TermsEditDialog";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { canSetLiabilityTerms } from "../../lib/roles";
import { formatRupiah, rupiahNumber, type Rupiah } from "../../lib/money";
import { CompactActions } from "../../components/chrome/CompactActions";
import { RowMenu, RowMenuButton, RowMenuDots } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { useIsMobile } from "../../layouts/shell";

// A creditor's own terms are a handful of rows, and the teams it trades with not many more: ONE large page of each (the
// contract's most, 200) holds them — the limits, what each team owes for *Terpakai*, the default's count and the picker.
const ONE_PAGE = 200;

// One limit, as a person reads it — the three states that never collapse to a number (CreditMeter's rule).
function LimitWords({ limit }: { limit: Rupiah | undefined }) {
  const { t } = useTranslation();
  const state = limitStateOf(limit);

  if (state === "unlimited") return <Text color="fg.subtle">{t("terms.limitUnlimited")}</Text>;
  if (state === "frozen") {
    return (
      <Badge colorPalette="error" size="sm">
        {t("terms.limitFrozen")}
      </Badge>
    );
  }
  return <Text fontWeight="medium">{formatRupiah(limit!)}</Text>;
}

// How much of a CEILING is used — the meter's bar, its rounding and its 80% / 100% marks (creditWarning), without the
// limit again beside it. An uncapped limit has no share: what the team owes is said instead.
function Usage({ limit, debt, testId }: { limit: Rupiah | undefined; debt: number; testId: string }) {
  const { t } = useTranslation();

  if (limitStateOf(limit) !== "capped") {
    return (
      <Text fontSize="sm" color="fg.muted" data-testid={testId}>
        {debt > 0 ? t("liabilityLimits.owes", { amount: formatRupiah(debt) }) : "—"}
      </Text>
    );
  }

  const cap = rupiahNumber(limit!);
  const pct = Math.floor((debt * 10000) / cap) / 100;
  const { near, over } = creditWarning(limit, debt);

  return (
    <Stack gap="1" minW="40" data-testid={testId}>
      <Progress.Root value={Math.min(pct, 100)} size="xs" colorPalette={over ? "error" : near ? "warning" : "brand"}>
        <Progress.Track>
          <Progress.Range />
        </Progress.Track>
      </Progress.Root>
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontSize="xs" color={over ? "error.fg" : near ? "warning.fg" : "fg.subtle"}>
          {formatRupiah(debt)} · {pct.toFixed(0)}%
        </Text>
        {near && (
          <Badge colorPalette={over ? "error" : "warning"} size="sm" data-testid={`${testId}-warn`}>
            {t(over ? "terms.warnOver" : "terms.warnNear")}
          </Badge>
        )}
      </Flex>
    </Stack>
  );
}

function teamKindKey(type: TeamType): string {
  switch (type) {
    case TeamType.WAREHOUSE:
      return "liability.kindWarehouse";
    case TeamType.SELLING:
      return "liability.kindSelling";
    default:
      return "liability.kindOther";
  }
}

// KEWAJIBAN ▸ BATAS & KETENTUAN (/liability/limits) — every limit this team set on other teams, and every change to them,
// on a page of its own (owner B, liability-is-its-own-menu-of-three: *"Limits & Terms — every team's debt limit and its
// change log, moved out of the team page"*; the prototype accepted, owner *"A"*). It reverses terms-live-on-the-pair-detail.
//
//   Batas & Ketentuan  [Gudang Pusat]                                                  [+ Atur Ketentuan]
//   Batas kredit yang Anda tetapkan untuk tim lain, dan setiap perubahannya.
//   ┌ Batas │ Riwayat perubahan ┐
//   Bawaan — semua tim tanpa batas sendiri   Tanpa batas        —                  [⋯ Ubah Ketentuan]
//   Toko Melati                              Rp 10.000.000      ▓▓▓▓▓▓▓░ 87% ⚠     [⋯ Ubah · Hapus]
//
// The default row leads (the-default-terms-row-is-a-dialog-on-the-list — its dialog opened from this page now), then
// each team's own row in the server's order (`LiabilityTermsList`, by counterparty). Ubah opens the centred
// TermsEditDialog on the row; Hapus asks first — the team falls back to the default; *Atur Ketentuan* sets one for a team
// without its own. *Riwayat perubahan* is every team's change log (`LiabilityTermsHistoryList` with no counterparty). The
// limits OTHER teams set on this one stay on the team page (the-debtor-sees-the-limits-set-on-it). Only those who may set
// terms get the button and the ⋯; the rest read.
export function LiabilityLimitsPage() {
  const { t } = useTranslation();
  const { current } = useTeam();
  const navigate = useNavigate();
  const phone = useIsMobile();

  const teamId = current?.teamId;
  const [tab, setTab] = useState("limits");
  const [historyPage, setHistoryPage] = useState(1);
  const [editing, setEditing] = useState<LiabilityTerms | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<LiabilityTerms | null>(null);
  const deleteTerms = useDeleteTerms();

  const termsQuery = useLiabilityTerms({ teamId, page: 1, pageSize: ONE_PAGE });
  // EVERY team this one trades with, settled ones too — what each owes for *Terpakai*, the teams on the default and the
  // ones *Atur Ketentuan* offers.
  const positionsQuery = useLiabilityPositions({ teamId, page: 1, pageSize: ONE_PAGE, unsettledOnly: false });

  // The default first, then the teams' own rows in the server's order. ⚠ A team that never set a default still sees the
  // default row — *Tanpa batas*, what an absent default means (the-threshold-defaults-to-unlimited) — so the one place it
  // is set is always there to open; its dialog then creates it.
  const hasDefault = (termsQuery.data?.terms ?? []).some((row) => row.counterpartyId === 0n);
  const rows = useMemo(() => {
    if (!termsQuery.data) return [];
    const own = [...termsQuery.data.terms];
    if (teamId !== undefined && !own.some((row) => row.counterpartyId === 0n)) {
      own.push(create(LiabilityTermsSchema, { teamId, counterpartyId: 0n }));
    }
    return own.sort((a, b) => (a.counterpartyId < b.counterpartyId ? -1 : a.counterpartyId > b.counterpartyId ? 1 : 0));
  }, [termsQuery.data, teamId]);
  const positions = useMemo(() => positionsQuery.data?.positions ?? [], [positionsQuery.data]);
  const withOwn = useMemo(
    () => new Set(rows.filter((r) => r.counterpartyId !== 0n).map((r) => r.counterpartyId.toString())),
    [rows],
  );
  // The teams this one trades with that have no limit of their own — the default governs them, and Atur Ketentuan offers them.
  const withoutOwn = useMemo(
    () => positions.filter((p) => !withOwn.has(p.counterpartyId.toString())).map((p) => p.counterpartyId),
    [positions, withOwn],
  );
  const debtOf = (id: bigint) => {
    const balance = positions.find((p) => p.counterpartyId === id)?.balance ?? 0;
    return balance > 0 ? balance : 0;
  };

  const ids = useMemo(
    () =>
      [...new Set([...rows.map((r) => r.counterpartyId), ...positions.map((p) => p.counterpartyId)].filter((id) => id !== 0n))],
    [rows, positions],
  );
  const teams = useTeamsByIds({ ids }).data ?? {};
  const nameOf = (id: bigint) =>
    id === 0n ? t("liabilityLimits.defaultName") : (teams[id.toString()]?.name ?? t("liability.teamFallback", { id: id.toString() }));
  const kindOf = (id: bigint) => {
    const team = teams[id.toString()];
    return team ? t(teamKindKey(team.type)) : undefined;
  };

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("liabilityLimits.title")}</Heading>
        <Text color="fg.muted">{t("liability.selectTeamView")}</Text>
      </Stack>
    );
  }

  const readerTeamId = current.teamId;
  // Setting a limit is the Owner's and Admin's of a selling team and a warehouse's Owner (canSetLiabilityTerms); a
  // monitor reads.
  const mayEdit = canWrite(current) && canSetLiabilityTerms(current.role);
  // ROOT and ADMIN write somebody else's terms — the reason is then required (a-limit-change-is-recorded).
  const overrideWriter = current.role === Role.ROOT || current.role === Role.ADMINISTRATOR;

  const itemsOf = (row: LiabilityTerms): (RowMenuItem | false)[] => [
    mayEdit && {
      id: "edit",
      label: t("terms.edit"),
      icon: Pencil,
      testId: `liability-limits-edit-${row.counterpartyId}`,
      onSelect: () => setEditing(row),
    },
    // ⚠ The default is edited, never removed here (⚠ my spec, accepted): removing it would lift every team without its
    // own at once — *Tanpa batas* in its dialog says the same thing on purpose.
    mayEdit &&
      row.counterpartyId !== 0n && {
        id: "remove",
        label: t("terms.remove"),
        icon: Trash2,
        testId: `liability-limits-remove-${row.counterpartyId}`,
        danger: true,
        onSelect: () => setRemoving(row),
      },
  ];

  const teamCell = (row: LiabilityTerms) => (
    <Stack gap="0" minW="0">
      <Text fontWeight="medium" lineClamp={2} data-testid={`liability-limits-team-${row.counterpartyId}`}>
        {nameOf(row.counterpartyId)}
      </Text>
      <Text fontSize="xs" color="fg.subtle" data-testid={row.counterpartyId === 0n ? "liability-limits-default-count" : undefined}>
        {row.counterpartyId === 0n
          ? t("liabilityLimits.defaultLine", { count: withoutOwn.length })
          : (kindOf(row.counterpartyId) ?? "")}
      </Text>
    </Stack>
  );

  const open = (row: LiabilityTerms) => {
    if (row.counterpartyId !== 0n) navigate(`/liability/${row.counterpartyId}`);
  };

  const loading = termsQuery.isPending || positionsQuery.isPending;
  const error = termsQuery.isError
    ? rpcError(termsQuery.error)
    : positionsQuery.isError
      ? rpcError(positionsQuery.error)
      : "";

  const limitsList = loading ? (
    <ListSkeleton testId="liability-limits-loading" />
  ) : rows.length === 0 ? (
    <EmptyHint icon={Gauge} size="sm" title={t("liabilityLimits.empty")} testId="liability-limits-empty" />
  ) : phone ? (
    // ONE BLOCK PER LIMIT (a-phone-reads-each-line-as-a-block) — the team and its limit, then how much of it is used, and
    // the ⋯ opening the same items as a bottom sheet.
    <Stack gap="0" data-testid="liability-limits-list" data-layout="blocks">
      {rows.map((row) => (
        <Box
          key={row.counterpartyId.toString()}
          py="2.5"
          px="1"
          borderBottomWidth="1px"
          borderColor="border.muted"
          cursor={row.counterpartyId === 0n ? undefined : "pointer"}
          bg={row.counterpartyId === 0n ? "bg.subtle" : undefined}
          data-testid={`liability-limits-row-${row.counterpartyId}`}
          onClick={() => open(row)}
        >
          <Flex justify="space-between" align="flex-start" gap="3">
            {teamCell(row)}
            <Flex align="center" gap="1" flexShrink={0} onClick={(e) => e.stopPropagation()}>
              <Box data-testid={`liability-limits-limit-${row.counterpartyId}`}>
                <LimitWords limit={row.creditLimit} />
              </Box>
              <RowMenuButton
                title={nameOf(row.counterpartyId)}
                items={itemsOf(row)}
                label={t("liabilityLimits.rowActions")}
                testId={`liability-limits-actions-${row.counterpartyId}`}
                menuTestId={`liability-limits-row-menu-${row.counterpartyId}`}
              />
            </Flex>
          </Flex>
          {row.counterpartyId !== 0n && (
            <Box mt="1.5">
              <Usage limit={row.creditLimit} debt={debtOf(row.counterpartyId)} testId={`liability-limits-used-${row.counterpartyId}`} />
            </Box>
          )}
        </Box>
      ))}
    </Stack>
  ) : (
    <Box overflowX="auto" w="full" maxW="full" minW="0">
      <Table.Root size="sm" data-testid="liability-limits-list">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("liabilityLimits.colTeam")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("liabilityLimits.colLimit")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("liabilityLimits.colUsed")}</Table.ColumnHeader>
            <Table.ColumnHeader />
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <RowMenu
              key={row.counterpartyId.toString()}
              title={nameOf(row.counterpartyId)}
              items={itemsOf(row)}
              testId={`liability-limits-row-menu-${row.counterpartyId}`}
            >
              <Table.Row
                cursor={row.counterpartyId === 0n ? undefined : "pointer"}
                // The rule the other rows are exceptions to — set apart by a quiet ground, never a colour of its own.
                bg={row.counterpartyId === 0n ? "bg.subtle" : undefined}
                data-testid={`liability-limits-row-${row.counterpartyId}`}
                data-default={row.counterpartyId === 0n ? "" : undefined}
                onClick={() => open(row)}
              >
                <Table.Cell maxW="22rem">{teamCell(row)}</Table.Cell>
                <Table.Cell whiteSpace="nowrap" data-testid={`liability-limits-limit-${row.counterpartyId}`}>
                  <LimitWords limit={row.creditLimit} />
                </Table.Cell>
                <Table.Cell>
                  {row.counterpartyId === 0n ? (
                    <Text color="fg.subtle">—</Text>
                  ) : (
                    <Usage limit={row.creditLimit} debt={debtOf(row.counterpartyId)} testId={`liability-limits-used-${row.counterpartyId}`} />
                  )}
                </Table.Cell>
                <Table.Cell w="1%">
                  <RowMenuDots label={t("liabilityLimits.rowActions")} testId={`liability-limits-actions-${row.counterpartyId}`} />
                </Table.Cell>
              </Table.Row>
            </RowMenu>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="liability-limits-page" data-layout={phone ? "phone" : undefined}>
      <Flex align="flex-start" gap="card" wrap={phone ? "nowrap" : "wrap"}>
        <Stack gap="0" flex="1" minW="0">
          <Flex align="center" gap="card">
            <Heading size="md">{t("liabilityLimits.title")}</Heading>
            <Badge colorPalette="brand" {...(phone ? { minW: "0", truncate: true } : {})}>
              {current.teamName}
            </Badge>
          </Flex>
          <Text fontSize="sm" color="fg.muted">
            {t("liabilityLimits.subtitle")}
          </Text>
        </Stack>
        {/* A phone's header action is its icon (a-phone-header-action-is-an-icon). */}
        {mayEdit &&
          (phone ? (
            <CompactActions
              menuLabel={t("common.actions")}
              actions={[{ id: "set", label: t("terms.setTerms"), icon: Plus, primary: true, testId: "liability-limits-set", onClick: () => setAdding(true) }]}
            />
          ) : (
            <Button colorPalette="brand" data-testid="liability-limits-set" onClick={() => setAdding(true)}>
              <Icon as={Plus} boxSize="4" />
              {t("terms.setTerms")}
            </Button>
          ))}
      </Flex>

      {error && (
        <Text color="error.fg" data-testid="liability-limits-error">
          {error}
        </Text>
      )}

      <Tabs.Root value={tab} onValueChange={(e) => setTab(e.value)} variant="line" lazyMount unmountOnExit>
        <Tabs.List>
          <Tabs.Trigger value="limits" data-testid="liability-limits-tab-limits">
            {t("liabilityLimits.tabLimits")}
          </Tabs.Trigger>
          <Tabs.Trigger value="history" data-testid="liability-limits-tab-history">
            {t("liabilityLimits.tabHistory")}
          </Tabs.Trigger>
          <Tabs.Indicator />
        </Tabs.List>

        <Tabs.Content value="limits" animationStyle="swap">
          {limitsList}
        </Tabs.Content>

        {/* EVERY TEAM'S CHANGES — the log the team page's *Limit changes* tab showed one pair of, here for all of them
            (`LiabilityTermsHistoryList` with no counterparty). */}
        <Tabs.Content value="history" animationStyle="swap">
          <ChangeLogPanel
            teamId={readerTeamId}
            counterpartyId={undefined}
            nameOf={nameOf}
            page={historyPage}
            onPageChange={setHistoryPage}
            phone={phone}
          />
        </Tabs.Content>
      </Tabs.Root>

      {/* EDIT — the centred dialog the team page's Terms tab opened, pinned to the row (the default row's says "every
          team without its own", never "team 0"). */}
      <TermsEditDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        teamId={readerTeamId}
        // A default row the server does not hold yet is created by its dialog, never "updated".
        editing={editing && (editing.counterpartyId !== 0n || hasDefault) ? editing : undefined}
        fixedCounterpartyId={editing?.counterpartyId}
        options={editing && editing.counterpartyId !== 0n ? [{ id: editing.counterpartyId, name: nameOf(editing.counterpartyId) }] : []}
        overrideWriter={overrideWriter}
      />

      {/* SET A LIMIT — for a team without its own: the same dialog, its picker offering those teams. */}
      <TermsEditDialog
        open={adding}
        onOpenChange={setAdding}
        teamId={readerTeamId}
        options={withoutOwn.map((id) => ({ id, name: nameOf(id) }))}
        overrideWriter={overrideWriter}
      />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t("terms.removeDialog.title", { name: removing ? nameOf(removing.counterpartyId) : "" })}
        message={t("terms.removeDialog.message")}
        confirmLabel={t("terms.removeDialog.confirm")}
        destructive
        onConfirm={async () => {
          if (!removing) return;
          // ⚠ The team falls back to the DEFAULT, which may be a limit too — never "no limit" unless no default is set.
          try {
            await deleteTerms.mutateAsync({ teamId: readerTeamId, counterpartyId: removing.counterpartyId, reason: "" });
            setRemoving(null);
          } catch (err) {
            toaster.create({ type: "error", title: rpcError(err) });
          }
        }}
      />
    </Stack>
  );
}
