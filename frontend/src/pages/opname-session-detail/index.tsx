import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Box, Button, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { ClipboardList, Flag, Grid3x3, Info, ListChecks, XCircle } from "lucide-react";

import { rpcError } from "../../api/clients";
import { type CompactAction, CompactActions } from "../../components/chrome/CompactActions";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { FootActions } from "../../components/chrome/FootActions";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { ChoiceFilter } from "../../components/pickers/ChoiceFilter";
import { RackSelect } from "../../components/pickers/RackSelect";
import { ParcelStatusChange } from "../../features/customShipment/ParcelStatusChange";
import { OpnamePlanBadge, OpnameRowStateBadge, OpnameSessionStatusBadge } from "../../features/opname/OpnameBadges";
import { OpnameIdentityCard } from "../../features/opname/OpnameIdentityCard";
import { OpnameTitleRow } from "../../features/opname/OpnameTitleRow";
import {
  useCancelOpnameSession,
  useOpnameRows,
  useOpnameSession,
  useSendBackOpnameRow,
} from "../../features/opname/queries";
import { ProductIdentityCard } from "../../features/products/ProductIdentityCard";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { useProductsByIds } from "../../features/products/queries";
import { useRacks } from "../../features/racks/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { type OpnameRow, OpnameRowStatus, OpnameSessionStatus } from "../../gen/warehouse/inventory/v1/opname_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { FILLS_PHONE, useIsMobile } from "../../layouts/shell";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { formatUnixDateTime } from "../../lib/datetime";
import { enterStep } from "../../lib/motion";
import { canManageOpname } from "../../lib/roles";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { personName } from "../../lib/users";
import { OpnameFigures } from "./components/OpnameFigures";
import { OpnameRows } from "./components/OpnameRows";

const PAGE_SIZE_OPTIONS = [20, 50, 100];

// WHICH ROWS — one at a time: where the counting stands, or only the rows that differ from the book.
type Lens = "created" | "counted" | "difference";

// OpnameSessionDetailPage — THE ADMIN'S WATCH PAGE (opname.md §How Staff Work On Session: "admin watch page and refresh
// opname session detail periodically"). Every row arrives here as staff mark it counted, WITH the book figure and the
// drafts' reasons — which is why it is the admin's, never staff's (a-count-is-blind-then-revealed). From here the admin
// sends a doubtful row back to counting (a-counted-row-is-read-only-until-sent-back), cancels an abandoned count
// (an-abandoned-count-waits-for-the-admin), or goes on to Finalize once every row is counted.
//
//   ← Opname #15 [Aktif] [Semua rak]                  [Batalkan Opname] [Finalisasi] [Hitung]
//     Oleh Dewi Lestari, 25 Des 2026, 13.58
//   [Baris dihitung 3 / 6 ▓▓▓░░░] [Selisih 2] [Rak 3] [Produk 5]
//   ⓘ Belum bisa finalisasi: masih ada 3 baris yang belum dihitung.
//   [⌕ Cari produk…              ] [▦ Semua rak ⌄] [☑ Semua status ⌄] [↺ Reset]
//   Rak · Produk · Tim · Sistem · Hitungan · Selisih · Alasan · Status · [↺ Hitung Ulang]
//
// The filled button is the count's next step: Hitung while rows are left, Finalisasi once none is. On a phone the acts are
// at the foot, that step the big one, and each row is a card.
//
// Built on OpnameService (inventory_v1/opname_*.go, accepted 2026-11-02 — the-count-prototype-is-accepted).
export function OpnameSessionDetailPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const params = useParams();
  const sessionId = BigInt(params.sessionId ?? "0");
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its tab.
  const backTo = cameFrom(location) ?? "/inventories/opname/sessions";

  const [lens, setLens] = useState<Lens | undefined>();
  const [q, setQ] = useState("");
  const [rack, setRack] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // Kept while its dialog closes, so the card in it does not empty first.
  const [sendingBack, setSendingBack] = useState<{ row: OpnameRow; open: boolean } | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const teamId = current?.teamId;
  const placementId = rack !== "" ? BigInt(rack) : 0n;
  const status =
    lens === "created" ? OpnameRowStatus.CREATED : lens === "counted" ? OpnameRowStatus.COUNTED : OpnameRowStatus.UNSPECIFIED;

  const detail = useOpnameSession({ teamId, sessionId });
  // THE TAB NAMES THE COUNT (the-browser-tab-names-the-page-and-its-record) — its number, as its title reads it, once it
  // is drawn; the section alone while it loads, fails, is not found or is not this person's to read (the branches below).
  const named = detail.data?.session;
  usePageTitle({ record: named && canManageOpname(current?.role) ? `#${named.id.toString()}` : undefined });
  const rows = useOpnameRows({
    teamId,
    sessionId,
    placementId,
    status,
    onlyDifferences: lens === "difference",
    q,
    page,
    pageSize,
  });
  const sendBack = useSendBackOpnameRow();
  const cancel = useCancelOpnameSession();
  const list = rows.data?.rows ?? [];
  const teams = useTeamsByIds({ ids: list.map((r) => r.teamId) });
  // The cover pictures, in one batch, as on the counting page.
  const products = useProductsByIds({ teamId, productIds: list.map((r) => r.productId) });
  // THE RACK FILTER'S RACKS, read beside the session (#134, the-speed-audits-old-findings-are-fixed-smallest-first): they
  // need only the warehouse, but the filter mounts under the session once it is named — the speed audit's
  // OpnameSessionDetail → UserByIDs → RackList. Handed to the picker, which then reads none of its own.
  const racks = useRacks({ warehouseId: teamId ?? 0n, enabled: teamId !== undefined && canManageOpname(current?.role) });
  const stick = useStickyTitle(named !== undefined && named !== null, isMobile);

  const refilter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  if (!current || teamId === undefined) {
    return <Text color="fg.muted">{t("opnameSession.selectTeam")}</Text>;
  }
  if (!canManageOpname(current.role)) {
    return (
      <Text color="fg.muted" data-testid="opname-detail-forbidden">
        {t("opnameSession.detail.managersOnly")}
      </Text>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (detail.isPending) return <ListSkeleton heading rows={3} testId="opname-detail-loading" />;

  const session = detail.data?.session ?? null;
  const back = () => navigate(backTo);

  if (!session) {
    return (
      <Stack gap="section">
        <OpnameTitleRow prefix="opname-detail" stuck={false} title={t("opnameSession.title")} onBack={back} />
        <Text color="error.fg" data-testid="opname-detail-error">
          {detail.isError ? rpcError(detail.error) : t("opnameSession.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  const sessionActors = detail.data?.actors ?? new Map<string, PublicUser>();
  const rowActors = rows.data?.actors ?? new Map<string, PublicUser>();
  const nameOf = (actors: Map<string, PublicUser>, id: bigint) => (id > 0n ? personName(actors.get(id.toString()), `#${id}`) : "");

  const active = session.status === OpnameSessionStatus.ACTIVE;
  // Counting, cancelling, finalizing and sending a row back are writes — the watch page only READS while the admin
  // team monitors the team.
  const works = active && canWrite(current);
  const allCounted = session.rowCount > 0n && session.countedRowCount === session.rowCount;
  const filtering = (q !== "" ? 1 : 0) + (rack !== "" ? 1 : 0) + (lens !== undefined ? 1 : 0);
  const go = (to: "count" | "finalize") =>
    navigate(`/inventories/opname/sessions/${sessionId}/${to}`, { state: fromHere(location) });

  const clearFilters = () =>
    refilter(() => {
      setQ("");
      setRack("");
      setLens(undefined);
    });

  async function confirmSendBack() {
    if (!sendingBack) return;
    try {
      await sendBack.mutateAsync({ teamId: teamId!, rowId: sendingBack.row.id });
      toaster.create({ type: "success", title: t("opnameSession.detail.sentBack", { code: sendingBack.row.placementCode }) });
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    }
  }

  async function confirmCancel() {
    try {
      await cancel.mutateAsync({ teamId: teamId!, sessionId });
      toaster.create({ type: "success", title: t("opnameSession.detail.cancelled", { id: sessionId.toString() }) });
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    }
  }

  // THE ACTS, the next step last on a desktop and the big one on a phone: Hitung while rows are left, Finalisasi once none is.
  const acts = (suffix = ""): CompactAction[] => {
    if (!works) return [];
    const count: CompactAction = {
      id: "count",
      label: t("opnameSession.active.count"),
      icon: ClipboardList,
      primary: !allCounted,
      testId: `opname-detail-count${suffix}`,
      onClick: () => go("count"),
    };
    const finalize: CompactAction = {
      id: "finalize",
      label: t("opnameSession.detail.finalize"),
      icon: Flag,
      primary: allCounted,
      disabled: !allCounted,
      testId: `opname-detail-finalize${suffix}`,
      onClick: () => go("finalize"),
    };

    return [
      {
        id: "cancel",
        label: t("opnameSession.detail.cancel"),
        icon: XCircle,
        danger: true,
        testId: `opname-detail-cancel${suffix}`,
        onClick: () => setCancelling(true),
      },
      ...(allCounted ? [count, finalize] : [finalize, count]),
    ];
  };
  const buttons = acts().map((act) => (
    <Button
      key={act.id}
      variant={act.primary ? "solid" : "outline"}
      colorPalette={act.danger ? "error" : act.primary ? "brand" : "gray"}
      flexShrink={0}
      disabled={act.disabled}
      data-testid={act.testId}
      onClick={act.onClick}
    >
      <Icon as={act.icon} boxSize="4" />
      {act.label}
    </Button>
  ));

  const titleRow = (stuck: boolean) => (
    <OpnameTitleRow
      prefix="opname-detail"
      stuck={stuck}
      title={t("opnameSession.detail.title", { id: session.id.toString() })}
      badges={
        <>
          <OpnameSessionStatusBadge status={session.status} />
          {!stuck && !isMobile && <OpnamePlanBadge plan={session.plan} />}
        </>
      }
      onBack={back}
      under={
        stuck ? undefined : (
          <>
            <Box data-testid="opname-detail-started">
              {t("opnameSession.detail.started", {
                who: nameOf(sessionActors, session.createdById),
                when: formatUnixDateTime(session.createdAtUnix),
              })}
            </Box>
            {session.finalizedById > 0n && (
              <Box data-testid="opname-detail-finalized">
                {t("opnameSession.detail.finalizedBy", {
                  who: nameOf(sessionActors, session.finalizedById),
                  when: formatUnixDateTime(session.finalizedAtUnix),
                })}
              </Box>
            )}
          </>
        )
      }
      actions={
        isMobile ? undefined : stuck ? (
          <Box data-testid="opname-detail-sticky-actions">
            <CompactActions menuLabel={t("opnameSession.detail.actions")} menuTestId="opname-detail-sticky-menu" actions={acts("-sticky")} />
          </Box>
        ) : (
          buttons
        )
      }
    />
  );

  const head = (
    <Box ref={stick.title} minW="0">
      {titleRow(false)}
    </Box>
  );

  // Why Finalisasi is off, under the figures that say how far the count has got.
  const figures = (
    <Stack gap="2" minW="0">
      <OpnameFigures session={session} />
      {works && !allCounted && (
        <Flex align="flex-start" gap="1.5" color="fg.muted" data-testid="opname-detail-finalize-wait">
          <Icon as={Info} boxSize="3.5" flexShrink={0} mt="0.5" />
          <Text fontSize="xs">
            {t("opnameSession.detail.finalizeWaits", { count: Number(session.rowCount - session.countedRowCount) })}
          </Text>
        </Flex>
      )}
    </Stack>
  );

  const results = (
    <Stack gap="card">
      <FilterBar active={filtering > 0} count={filtering} onClear={clearFilters} reset testId="opname-detail-filters">
        <SettledSearch
          word={q}
          onSearch={(word) => refilter(() => setQ(word))}
          placeholder={t("opnameSession.detail.search")}
          testId="opname-detail-search"
          fill
        />
        <FilterField w="14rem" testId="opname-detail-rack-filter">
          {/* Every row stands on a rack — a count reads the racks, never what is not put away. */}
          <RackSelect
            warehouseId={teamId}
            racks={racks}
            value={rack}
            onChange={(v) => refilter(() => setRack(v))}
            allowUnplaced={false}
            sheetTitle={t("opnameSession.detail.table.rack")}
            placeholder={t("opnameSession.detail.rackAll")}
            icon={Grid3x3}
            clearable
          />
        </FilterField>
        <FilterField w="13rem" testId="opname-detail-lens-filter">
          <ChoiceFilter<Lens>
            icon={ListChecks}
            value={lens}
            onChange={(v) => refilter(() => setLens(v))}
            options={[
              { value: "created", label: t("opnameSession.detail.lens.created") },
              { value: "counted", label: t("opnameSession.detail.lens.counted") },
              { value: "difference", label: t("opnameSession.detail.lens.difference") },
            ]}
            placeholder={t("opnameSession.detail.lensAll")}
            testId="opname-detail-lens"
          />
        </FilterField>
      </FilterBar>

      {rows.isError ? (
        <Text color="error.fg" data-testid="opname-detail-rows-error">
          {rpcError(rows.error)}
        </Text>
      ) : rows.isPending ? (
        <ListSkeleton rows={3} testId="opname-detail-rows-loading" />
      ) : (
        <RefreshOverlay busy={rows.isFetching}>
          <OpnameRows
            rows={list}
            products={products.data}
            teams={teams.data}
            nameOf={(id) => nameOf(rowActors, id)}
            onSendBack={works ? (row) => setSendingBack({ row, open: true }) : undefined}
            onClear={filtering > 0 ? clearFilters : undefined}
          />
        </RefreshOverlay>
      )}

      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={rows.data?.hasNext}
        resetKey={`${lens ?? ""}:${q}:${rack}:${pageSize}`}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="opname-detail-pager"
      />
    </Stack>
  );

  // One block after the other, as every detail page arrives.
  const arrives = (step: number, node: ReactNode) => (
    <Box minW="0" {...enterStep(step)}>
      {node}
    </Box>
  );

  return (
    <Flex
      {...(isMobile ? { ...FILLS_PHONE, flex: "1", layerStyle: "phoneText" } : {})}
      direction="column"
      minW="0"
      data-testid="opname-detail-page"
    >
      <ProductStickyStrip prefix="opname-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
        {titleRow(true)}
      </ProductStickyStrip>

      <Stack gap="section" flex="1" minW="0">
        {arrives(0, head)}
        {arrives(1, figures)}
        {arrives(2, results)}
        {isMobile && (
          <FootActions
            menuLabel={t("opnameSession.detail.actions")}
            menuTestId="opname-detail-menu"
            testId="opname-detail-foot"
            actions={acts()}
          />
        )}
      </Stack>

      {/* Which row, and what happens to its state (an-act-names-its-record-and-its-status-move); a drawer on a phone. */}
      {sendingBack && (
        <ConfirmDialog
          open={sendingBack.open}
          sheetOnPhone
          destructive={false}
          onOpenChange={(open) => setSendingBack({ ...sendingBack, open })}
          title={t("opnameSession.detail.sendBackTitle")}
          confirmLabel={t("opnameSession.detail.sendBackConfirm")}
          onConfirm={confirmSendBack}
        >
          <ProductIdentityCard
            product={{
              name: sendingBack.row.productName,
              productCode: sendingBack.row.productCode,
              defaultImageUrl: products.data?.get(sendingBack.row.productId.toString())?.defaultImageUrl ?? "",
              defaultImageThumbnailUrl: products.data?.get(sendingBack.row.productId.toString())?.defaultImageThumbnailUrl ?? "",
            }}
            testId="opname-send-back-identity"
          />
          <ParcelStatusChange
            from={<OpnameRowStateBadge row={sendingBack.row} />}
            to={<OpnameRowStateBadge row={{ status: OpnameRowStatus.CREATED, revealed: false }} />}
            testId="opname-send-back-status"
          />
          <Text>{t("opnameSession.detail.sendBackMessage", { code: sendingBack.row.placementCode })}</Text>
        </ConfirmDialog>
      )}
      <ConfirmDialog
        open={cancelling}
        sheetOnPhone
        onOpenChange={setCancelling}
        title={t("opnameSession.detail.cancel")}
        confirmLabel={t("opnameSession.detail.cancel")}
        dismissLabel={t("opnameSession.detail.cancelDismiss")}
        onConfirm={confirmCancel}
      >
        <OpnameIdentityCard session={session} testId="opname-cancel-identity" />
        <ParcelStatusChange
          from={<OpnameSessionStatusBadge status={session.status} />}
          to={<OpnameSessionStatusBadge status={OpnameSessionStatus.CANCEL} />}
          testId="opname-cancel-status"
        />
        <Text>{t("opnameSession.detail.cancelMessage")}</Text>
      </ConfirmDialog>
    </Flex>
  );
}
