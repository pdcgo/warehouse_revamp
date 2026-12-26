import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Alert, Box, Button, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { ArrowLeftRight, CircleCheck, ClipboardCheck, Flag, HandCoins, Info, Package, PackagePlus, TriangleAlert } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { CompactAction } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { ParcelStatusChange } from "../../features/customShipment/ParcelStatusChange";
import { OpnamePlanBadge, OpnameSessionStatusBadge } from "../../features/opname/OpnameBadges";
import { OpnameIdentityCard } from "../../features/opname/OpnameIdentityCard";
import { OpnameTitleRow } from "../../features/opname/OpnameTitleRow";
import { useFinalizeOpnameSession, useOpnameFinalizePreview, useOpnameSession } from "../../features/opname/queries";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../../features/orders/SummaryCard";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { useProductsByIds } from "../../features/products/queries";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { OpnameFinalizeBlock, OpnameSessionStatus } from "../../gen/warehouse/inventory/v1/opname_pb";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { FILLS_PHONE, useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { formatRupiahNumber } from "../../lib/money";
import { canManageOpname } from "../../lib/roles";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { SettlementRows } from "./components/SettlementRows";

const BLOCK_KEY: Record<OpnameFinalizeBlock, string> = {
  [OpnameFinalizeBlock.UNSPECIFIED]: "",
  [OpnameFinalizeBlock.NOT_ACTIVE]: "opnameSession.finalize.block.notActive",
  [OpnameFinalizeBlock.ROWS_NOT_COUNTED]: "opnameSession.finalize.block.rowsNotCounted",
  [OpnameFinalizeBlock.OWN_COUNT]: "opnameSession.finalize.block.ownCount",
};

// OpnameFinalizePage — WHAT FINALIZE WILL POST, before it does (opname.md §How We Manage Stock Problem In Warehouses).
// Each product is settled over all its racks: broken is posted as written, and only the rest is netted — short is lost,
// over claims an old loss back and then mints, 0 is a move (broken-posts-as-written-the-rest-nets). Each line is a batch,
// oldest first, broken before lost (broken-takes-its-batch-before-lost). One table: the product and its difference once,
// and a row for each kind that difference is made of.
//
//   ← Finalisasi Opname #21 [Satu rak]                                     [⚑ Finalisasi]
//   ░ ⓘ Di bawah ini ringkasan temuan dan selisih barang, batch yang dikurangi dipilih otomatis … ░
//   [Utang gudang Rp 154.000] [Klaim kembali] [Stok baru] [Pindah rak] [Produk]
//   Produk          Tim          Sistem Hitungan Selisih  Jenis        Batch Unit     Harga     Jumlah
//   Minyak Goreng   Toko Anggrek     10       7      −3   [Hilang]     #31     2  Rp 30.000  Rp 60.000
//                                                         [Hilang]     #34     1  Rp 32.000  Rp 32.000
//
// Finalizing IS the agreement (finalizing-is-the-agreement), so the second person reads this and confirms — and is never
// one of the session's counters (nobody-finalizes-their-own-count).
export function OpnameFinalizePage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const params = useParams();
  const sessionId = BigInt(params.sessionId ?? "0");
  const [confirming, setConfirming] = useState(false);

  const teamId = current?.teamId;
  const detail = useOpnameSession({ teamId, sessionId });
  const preview = useOpnameFinalizePreview({ teamId, sessionId });
  const finalize = useFinalizeOpnameSession();
  const settled = preview.data?.products ?? [];
  const teams = useTeamsByIds({ ids: settled.map((p) => p.teamId) });
  // The cover pictures, in one batch, as on the counting page.
  const products = useProductsByIds({ teamId, productIds: settled.map((p) => p.productId) });
  // THE TAB NAMES THE COUNT (the-browser-tab-names-the-page-and-its-record) — this sub-page's own heading, its words
  // without the number (Finalisasi Opname), from the first render; the count's number, as the heading reads it, once the
  // page is drawn — nothing while it loads, fails, is not found or is not this person's to read (the branches below).
  const drawn = canManageOpname(current?.role) && detail.data?.session && preview.data;
  usePageTitle({
    heading: t("opnameSession.finalize.heading"),
    record: current && drawn ? `#${sessionId.toString()}` : undefined,
  });
  const stick = useStickyTitle(Boolean(drawn), isMobile);

  if (!current || teamId === undefined) return <Text color="fg.muted">{t("opnameSession.selectTeam")}</Text>;
  if (!canManageOpname(current.role)) {
    return (
      <Text color="fg.muted" data-testid="opname-finalize-forbidden">
        {t("opnameSession.detail.managersOnly")}
      </Text>
    );
  }
  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (detail.isPending || preview.isPending) return <ListSkeleton heading rows={3} testId="opname-finalize-loading" />;

  const toDetail = `/inventories/opname/sessions/${sessionId}`;
  // Back is where the page was opened (a-form-returns-where-it-was-opened); once finalized, the count itself.
  const back = () => navigate(cameFrom(location) ?? toDetail);
  const session = detail.data?.session ?? null;
  const data = preview.data;
  if (!session || !data) {
    return (
      <Stack gap="section">
        <OpnameTitleRow prefix="opname-finalize" stuck={false} title={t("opnameSession.finalize.heading")} onBack={back} />
        <Text color="error.fg" data-testid="opname-finalize-error">
          {detail.isError ? rpcError(detail.error) : preview.isError ? rpcError(preview.error) : t("opnameSession.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  const blocked = data.block !== OpnameFinalizeBlock.UNSPECIFIED;
  const active = session.status === OpnameSessionStatus.ACTIVE;
  const finished = session.status === OpnameSessionStatus.FINISH;
  const moved = data.products.reduce((sum, p) => sum + p.movedCount, 0n);
  const card = { large: true, small: isMobile } as const;

  async function confirmFinalize() {
    try {
      await finalize.mutateAsync({ teamId: teamId!, sessionId });
      toaster.create({ type: "success", title: t("opnameSession.finalize.done", { id: sessionId.toString() }) });
      navigate(toDetail);
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    }
  }

  const act = (suffix = ""): CompactAction | false =>
    active && {
      id: "finalize",
      label: t("opnameSession.detail.finalize"),
      icon: Flag,
      primary: true,
      disabled: blocked,
      testId: `opname-finalize-submit${suffix}`,
      onClick: () => setConfirming(true),
    };

  const titleRow = (stuck: boolean) => (
    <OpnameTitleRow
      prefix="opname-finalize"
      stuck={stuck}
      title={t("opnameSession.finalize.title", { id: sessionId.toString() })}
      badges={!stuck && !isMobile && <OpnamePlanBadge plan={session.plan} />}
      onBack={back}
      actions={
        !isMobile &&
        active && (
          <Button
            size={stuck ? "xs" : undefined}
            colorPalette="brand"
            flexShrink={0}
            disabled={blocked}
            onClick={() => setConfirming(true)}
            data-testid={stuck ? "opname-finalize-submit-sticky" : "opname-finalize-submit"}
          >
            <Icon as={Flag} boxSize="4" />
            {t("opnameSession.detail.finalize")}
          </Button>
        )
      }
    />
  );

  return (
    <Flex
      {...(isMobile ? { ...FILLS_PHONE, flex: "1", layerStyle: "phoneText" } : {})}
      direction="column"
      minW="0"
      data-testid="opname-finalize-page"
    >
      <ProductStickyStrip prefix="opname-finalize" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
        {titleRow(true)}
      </ProductStickyStrip>

      <Stack gap="section" flex="1" minW="0">
        <Box ref={stick.title}>{titleRow(false)}</Box>

        {!active ? (
          <EmptyHint
            icon={ClipboardCheck}
            title={finished ? t("opnameSession.finalize.finished") : t("opnameSession.finalize.block.notActive")}
            testId="opname-finalize-finished"
          />
        ) : (
          <>
            {blocked && (
              <Alert.Root status="warning" data-testid={`opname-finalize-block-${data.block}`}>
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>
                    {t(BLOCK_KEY[data.block], { left: (session.rowCount - session.countedRowCount).toString() })}
                  </Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            {/* What the figures under it are, while there is something to check. */}
            {data.products.length > 0 && (
              <Alert.Root status="neutral" bg="bg.muted" color="fg" data-testid="opname-finalize-notice">
                <Alert.Indicator color="warning.solid">
                  <Icon as={Info} />
                </Alert.Indicator>
                <Alert.Content>
                  <Alert.Description color="fg">{t("opnameSession.finalize.notice")}</Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            <SummaryStrip testId="opname-finalize-summary">
              <SummaryCard
                {...card}
                emphasis
                double
                tall={tallWhenOdd(5, isMobile)}
                icon={TriangleAlert}
                label={t("opnameSession.finalize.summary.owed")}
                value={formatRupiahNumber(data.owedAmount)}
                note={t("opnameSession.finalize.summary.owedLine")}
                testId="opname-finalize-owed"
              />
              <SummaryCard
                {...card}
                icon={HandCoins}
                label={t("opnameSession.finalize.summary.claimed")}
                value={formatRupiahNumber(data.claimedAmount)}
                note={t("opnameSession.finalize.summary.claimedLine")}
                testId="opname-finalize-claimed"
              />
              <SummaryCard
                {...card}
                icon={PackagePlus}
                label={t("opnameSession.finalize.summary.minted")}
                value={formatRupiahNumber(data.mintedAmount)}
                note={t("opnameSession.finalize.summary.mintedLine")}
                testId="opname-finalize-minted"
              />
              <SummaryCard
                {...card}
                icon={ArrowLeftRight}
                label={t("opnameSession.finalize.summary.moved")}
                value={t("opnameSession.finalize.summary.movedValue", { count: Number(moved) })}
                note={t("opnameSession.finalize.summary.movedLine")}
                testId="opname-finalize-moved"
              />
              <SummaryCard
                {...card}
                icon={Package}
                label={t("opnameSession.finalize.summary.products")}
                value={data.products.length.toString()}
                note={t("opnameSession.finalize.summary.productsLine")}
                testId="opname-finalize-products"
              />
            </SummaryStrip>

            {data.products.length === 0 ? (
              <EmptyHint
                icon={CircleCheck}
                title={t("opnameSession.finalize.nothing")}
                description={t("opnameSession.finalize.nothingHint")}
                testId="opname-finalize-nothing"
              />
            ) : (
              <SettlementRows settled={data.products} products={products.data} teams={teams.data} />
            )}
          </>
        )}

        {isMobile && <FootActions menuLabel={t("opnameSession.detail.actions")} testId="opname-finalize-foot" actions={[act()]} />}
      </Stack>

      {/* Which count, and what happens to it (an-act-names-its-record-and-its-status-move); a drawer on a phone. */}
      <ConfirmDialog
        open={confirming}
        sheetOnPhone
        onOpenChange={setConfirming}
        destructive={false}
        title={t("opnameSession.finalize.heading")}
        confirmLabel={t("opnameSession.detail.finalize")}
        dismissLabel={t("opnameSession.create.dismiss")}
        onConfirm={confirmFinalize}
      >
        <OpnameIdentityCard session={session} testId="opname-finalize-identity" />
        <ParcelStatusChange
          from={<OpnameSessionStatusBadge status={session.status} />}
          to={<OpnameSessionStatusBadge status={OpnameSessionStatus.FINISH} />}
          testId="opname-finalize-status"
        />
        <Text>{t("opnameSession.finalize.confirmMessage", { owed: formatRupiahNumber(data.owedAmount).replace(" ", "\u00a0") })}</Text>
      </ConfirmDialog>
    </Flex>
  );
}
