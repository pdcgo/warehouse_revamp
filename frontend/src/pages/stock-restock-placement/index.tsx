import { useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Flex, Grid, Heading, Icon, IconButton, Spacer, Stack, Text, useBreakpointValue } from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight, PackageCheck } from "lucide-react";

import { rpcError } from "../../api/clients";
import { RestockStatus } from "../../gen/warehouse/stock/v1/restock_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { CompactActions } from "../../components/chrome/CompactActions";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ReadyLine, type ReadyLineItem } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { useProductsByIds } from "../../features/products/queries";
import { RestockStatusBadge } from "../../features/stock/RestockStatusBadge";
import { usePlaceStockRestock, useStockRestock } from "../../features/stock/queries";
import { useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { useElementSize, useElementWidth } from "../../lib/useElementWidth";
import { jumpTo } from "../../lib/useScrollSpy";
import { LineCard, lineLayout } from "./components/LineCard";
import { PcsMark } from "./components/PcsMark";
import { RestockSummary } from "./components/RestockSummary";
import { type LineDraft, emptyLine, lineBlocker, lineState } from "./draft";
import { PLACEMENT_PENDING } from "./pending";

// StockRestockPlacementPage — a warehouse member puts an ARRIVED restock on its racks (docs/business/stock_thoni/
// restock_flow.md: "Check PIC Staff Gudang (Placement)", "Penempatan Rak", "Tandai Di terima Gudang"), at
// /stock/restock/:txId/placement. In the LOOK of the restock accept page (tampilan-ikut-layar-yang-ada) — a sticky header
// with what Place waits for, the lines on the left and the restock's record on the right — with the flow's rules:
//
//   - only while the restock is ARRIVED; any other status is said plainly, with the way back;
//   - each line's rows (good → rack, broken → rack, lost → no rack) add up to exactly what was sent;
//   - a rack comes from THIS warehouse (stock_service's RackList, scoped to it);
//   - Place confirms, then RestockPlace freezes each unit's cost and moves the restock to approved.
export function StockRestockPlacementPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const { current } = useTeam();
  const { txId: raw } = useParams();
  const txId = /^\d+$/.test(raw ?? "") ? BigInt(raw!) : 0n;
  const p = "stock.placement";

  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  const [linesRef, linesWidth] = useElementWidth<HTMLDivElement>();
  const [headerRef, header] = useElementSize<HTMLDivElement>();
  const pageRef = useRef<HTMLDivElement>(null);

  const backTo = cameFrom(useLocation()) ?? `/stock/restock/${raw ?? ""}`;
  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;

  const detail = useStockRestock(warehouseId, txId);
  const place = usePlaceStockRestock();
  const items = detail.data?.items ?? [];
  const products = useProductsByIds({ teamId: warehouseId, productIds: items.map((i) => i.skuId) }).data;

  // Only what is typed is state; an untouched line reads as one good row holding every unit.
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const draftOf = (itemId: bigint) => drafts[itemId.toString()] ?? emptyLine(itemId);
  const updater = (itemId: bigint) => (fn: (d: LineDraft) => LineDraft) =>
    setDrafts((prev) => ({ ...prev, [itemId.toString()]: fn(prev[itemId.toString()] ?? emptyLine(itemId)) }));

  const restock = detail.data?.restock;
  const units = items.reduce((sum, i) => sum + i.count, 0n);
  const lines = items.map((item) => {
    const draft = draftOf(item.id);
    return { item, draft, st: lineState(item.count, draft) };
  });
  const nameOf = (skuId: bigint) => products?.get(skuId.toString())?.name ?? t(`${p}.productRef`, { id: skuId.toString() });

  const missing: ReadyLineItem[] = lines
    .filter((l) => !l.st.ready)
    .map((l) => ({ id: `line-${l.item.id}`, label: t(`${p}.missing.${lineBlocker(l.st)}`, { name: nameOf(l.item.skuId) }) }));
  const ready = lines.length > 0 && missing.length === 0;
  const placed = lines.reduce((sum, l) => sum + (l.st.placed > l.item.count ? l.item.count : l.st.placed), 0n);
  const tone = placed > 0n && lines.every((l) => l.st.ready) ? "success" : "info";

  function jumpToMissing(id: string) {
    const el = pageRef.current?.querySelector<HTMLElement>(`[data-jump="${id}"]`);
    if (el) jumpTo(el);
  }

  async function submit() {
    if (warehouseId === undefined || !restock) return;
    setSubmitError("");

    try {
      await place.mutateAsync({
        warehouseId,
        txId: restock.id,
        // Built from the restock's own lines, every row with the count it shows.
        placements: lines.flatMap(({ item, draft, st }) =>
          draft.rows.map((row, i) => {
            const count = st.effective[i]!;
            const notes = row.notes.trim() || undefined;
            if (row.kind === "good") {
              return { placement: { case: "slot" as const, value: { itemId: item.id, count, rackId: row.rack!.id } } };
            }
            if (row.kind === "broken") {
              // No image_of_proof_url: nothing uploads the photo yet (PLACEMENT_PENDING `photo`).
              return { placement: { case: "broken" as const, value: { itemId: item.id, count, rackId: row.rack!.id, notes } } };
            }
            return { placement: { case: "lost" as const, value: { itemId: item.id, count, notes } } };
          }),
        ),
      });
      toaster.create({ type: "success", title: t(`${p}.saved`, { id: restock.id.toString() }) });
      if (lines.some(({ draft }) => draft.rows.some((r) => r.kind === "broken" && r.photo))) {
        toaster.create({ type: "warning", title: t(`${p}.photoNotKept`) });
      }
      void navigate(backTo);
    } catch (err) {
      setSubmitError(rpcError(err));
      toaster.create({ type: "error", title: t(`${p}.failed`), description: rpcError(err) });
    }
  }

  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t(`${p}.back`)}
      title={t(`${p}.back`)}
      onClick={() => navigate(backTo)}
      data-testid="placement-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t(`${p}.heading`)}</Heading>
        <Text color="fg.muted" data-testid="placement-not-warehouse">
          {t(`${p}.warehouseOnly`)}
        </Text>
      </Stack>
    );
  }

  if (detail.isPending && txId > 0n) {
    return <ListSkeleton heading rows={3} testId="placement-loading" />;
  }

  if (detail.isError || !restock) {
    return (
      <Stack gap="section">
        <Box>{back}</Box>
        <Text color="error.fg" data-testid="placement-error">
          {detail.isError ? rpcError(detail.error) : t(`${p}.notFound`)}
        </Text>
      </Stack>
    );
  }

  // NOT ARRIVED — the flow places only an arrived restock (lastStatus !== "arrived" → IllegalOperation). Said plainly,
  // rather than a form whose Place the server would refuse.
  if (restock.status !== RestockStatus.ARRIVED) {
    return (
      <Stack gap="section" animationStyle="enter" data-testid="placement-page">
        <Flex align="center" gap="card" wrap="wrap">
          {back}
          <Heading size="md">{t(`${p}.heading`)}</Heading>
          <RestockStatusBadge status={restock.status} />
        </Flex>
        <Alert.Root status="info" maxW="3xl" data-testid="placement-not-arrived">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t(`${p}.notArrived.title`, { id: restock.id.toString() })}</Alert.Title>
            <Alert.Description>{t(`${p}.notArrived.description`)}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
        <Button
          variant="outline"
          alignSelf="flex-start"
          data-testid="placement-open-restock"
          onClick={() => navigate(`/stock/restock/${restock.id}`)}
        >
          <Icon as={ArrowUpRight} boxSize="4" />
          {t(`${p}.openRestock`)}
        </Button>
      </Stack>
    );
  }

  const progress = (
    <Stack gap="1" align={mobile ? "flex-start" : "flex-end"} minW="0">
      <Flex align="center" gap="1.5" fontSize="sm" data-tone={tone} data-testid="placement-progress">
        <PcsMark tone={tone}>{t(`${p}.progressPcs`, { placed: placed.toString(), units: units.toString() })}</PcsMark>
        <Text>{t(`${p}.progressPlaced`)}</Text>
      </Flex>
      <ReadyLine missing={missing} readyLabel={t(`${p}.ready`)} testId="placement-ready-line" onSelect={jumpToMissing} />
    </Stack>
  );

  const layout = lineLayout(linesWidth);
  const linesColumn = (
    <Stack ref={linesRef} gap="section" minW="0" data-testid="placement-lines">
      {lines.map(({ item, draft, st }) => {
        const product = products?.get(item.skuId.toString());
        return (
          <LineCard
            key={item.id.toString()}
            item={item}
            name={nameOf(item.skuId)}
            productCode={product?.productCode ?? ""}
            imageUrl={product?.defaultImageUrl}
            thumbnailUrl={product?.defaultImageThumbnailUrl}
            unitCosts={{
              price: item.total / item.count,
              shipping: units > 0n ? restock.shippingFee / units : 0n,
              additional: units > 0n ? restock.additionalShippingFee / units : 0n,
            }}
            warehouseId={restock.warehouseId}
            draft={draft}
            st={st}
            layout={layout}
            photoMark={<NotImplemented list={PLACEMENT_PENDING} id="photo" />}
            update={updater(item.id)}
          />
        );
      })}
    </Stack>
  );

  return (
    <Stack
      ref={pageRef}
      gap="section"
      animationStyle="enter"
      data-testid="placement-page"
      style={{ ["--placement-header-h" as string]: `${header.height}px` }}
    >
      {/* The header rides at the top of the scroll — Place and what it waits for stay in reach on a long delivery. On a
          phone it is ONE row, Place as its icon, and the progress comes down under it. */}
      <Box ref={headerRef} position="sticky" top="0" zIndex="1" bg="bg" borderBottomWidth="1px" borderColor="border" py="card">
        <Flex align="center" gap={mobile ? "2" : "card"} wrap={mobile ? "nowrap" : "wrap"}>
          {back}
          <Heading size="md" truncate>
            {t(`${p}.heading`)}
          </Heading>
          <RestockStatusBadge status={restock.status} />
          <Spacer />
          {mobile ? (
            <CompactActions
              menuLabel={t(`${p}.more`)}
              actions={[
                {
                  id: "place",
                  label: t(`${p}.action`),
                  icon: PackageCheck,
                  primary: true,
                  disabled: !ready || place.isPending,
                  testId: "placement-submit",
                  onClick: () => setConfirmOpen(true),
                },
              ]}
            />
          ) : (
            <>
              {progress}
              <Button
                colorPalette="brand"
                disabled={!ready}
                loading={place.isPending}
                data-testid="placement-submit"
                onClick={() => setConfirmOpen(true)}
              >
                <Icon as={PackageCheck} boxSize="4" />
                {t(`${p}.action`)}
              </Button>
            </>
          )}
        </Flex>
      </Box>

      {mobile && progress}

      {submitError && (
        <Text color="error.fg" data-testid="placement-submit-error">
          {submitError}
        </Text>
      )}

      <NotImplementedSummary list={PLACEMENT_PENDING} />

      {/* ONE tree at every width — only the columns change. Swapping parents at `xl` remounted every line (and closed an
          open rack picker) whenever a scrollbar coming or going moved the window across the breakpoint. */}
      <Grid templateColumns={wide ? "minmax(0, 1fr) 20rem" : "minmax(0, 1fr)"} gap="section" alignItems="start">
        {linesColumn}
        <RestockSummary restock={restock} narrow={wide} />
      </Grid>

      {/* Placing freezes each unit's cost and approves the restock — it cannot be undone, so it confirms, saying the count. */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive={false}
        title={t(`${p}.confirm.title`)}
        confirmLabel={t(`${p}.confirm.label`)}
        onConfirm={submit}
      >
        <Text fontSize="sm" data-testid="placement-confirm-count">
          {t(`${p}.confirm.count`, {
            good: lines.reduce((s, l) => s + l.st.good, 0n).toString(),
            broken: lines.reduce((s, l) => s + l.st.broken, 0n).toString(),
            lost: lines.reduce((s, l) => s + l.st.lost, 0n).toString(),
          })}
        </Text>
        <Text fontSize="sm" color="fg.muted">
          {t(`${p}.confirm.message`)}
        </Text>
      </ConfirmDialog>
    </Stack>
  );
}
