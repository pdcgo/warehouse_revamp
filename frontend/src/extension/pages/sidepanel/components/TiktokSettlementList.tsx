import { useState } from "react";
import type { KeyboardEvent } from "react";
import { Badge, Box, Button, Flex, HStack, Icon, SegmentGroup, Spinner, Stack, Text } from "@chakra-ui/react";
import { ChevronDown, ChevronUp, CloudOff, Inbox, LogIn, RotateCw } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { CopyText } from "../../../../components/chrome/CopyText";
import { EmptyHint } from "../../../../components/feedback/EmptyHint";
import { RefreshOverlay } from "../../../../components/feedback/RefreshOverlay";
import { useAuth } from "../../../../features/auth/AuthContext";
import { SettlementStatus } from "../../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import type { TiktokSettlement } from "../../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../../lib/datetime";
import { formatSignedRupiah } from "../../../../lib/money";
import type { SettlementPeriod } from "../../../shopee/settlement";
import { TRADE_TYPE_ORDER, adjustmentWordsOf, toSettleReasonWordsOf } from "../../../tiktok/settlementLabels";
import { SETTLEMENT_PERIODS, settlementListStateOf } from "../settlement";
import {
  TIKTOK_SETTLEMENT_VIEWS,
  isEstimated,
  tiktokRowDateOf,
  tiktokSettlementAskKey,
  tiktokSettlementAskOf,
  useTiktokSettlementPages,
} from "../tiktokSettlement";
import type { TiktokSettlementView } from "../tiktokSettlement";
import { DetailField } from "./SettlementList";
import {
  TiktokDetailSync,
  TiktokRowSyncCheck,
  TiktokRowSyncMark,
  TiktokSyncBar,
  TiktokSyncConfirm,
  TiktokSyncScope,
  TiktokSyncShopField,
} from "./TiktokSettlementSync";

// PENYELESAIAN ON A TIKTOK SHOP TAB — Seller Center's *Transaksi* page (`/finance/transactions`), its rows as the page
// lists them (the-panel-also-reads-tiktok-shop, its 🔄 *Step 5's probe* and the ⚠ my spec under it), read through the
// service worker's `TiktokSettlementService.ExtractSettlementList` — drawn as Shopee's Penyelesaian list is
// (SettlementList.tsx: the same segments, rows, detail, Muat Lagi and failure states; its detail line is that file's own
// `DetailField`):
//   a tab         Selesai (the default — the page's own first tab) / Untuk Dibayar — the page's two tabs
//   a period      Bulan Ini (the default) / Minggu Ini / 30 Hari — Shopee's own buttons and rule (by the settlement's
//                 time on Selesai, by the order's on Untuk Dibayar: the route's)
//   a head        "Transaksi" and TikTok's own count of the tab's rows over the period (`total`)
//   a row each    its date (Selesai: the settlement's; Untuk Dibayar: the order's), the amount signed "+Rp" / "−Rp" (Untuk
//                 Dibayar: marked *Perkiraan* — TikTok's estimate), the badge in the page's words (*Pesanan*; an
//                 adjustment *Penyesuaian* with its own words beside it), why an Untuk Dibayar row waits (the page's
//                 words), and the row's *ID pesanan/penyesuaian* (copy)
//   its detail    tapping a row opens it in place: the ID (copy), the type, the order's date, the settlement's (or the
//                 estimated) date, why it waits, *Pendapatan*, *Biaya*, *Jumlah penyelesaian pembayaran* (Untuk
//                 Dibayar: *Perkiraan jumlah …*) and the order number when it belongs to one (copy)
//   "Muat Lagi"   while TikTok has more: the next 20 under the rows
//   the states    loading · empty · not signed in to Seller Center · failed (Coba Lagi)
// It READS ONLY WHILE ITS TAB IS PICKED (`active`); picking it again reads again (rule 10), the rows kept on screen,
// dimmed, while they do; another tab or period keeps them dimmed until its own land. It reads Seller Center only — so it
// lists signed out of the warehouse too.
// ITS SELESAI ROWS SYNC TO OUR SETTLEMENT, BY HAND (the-extension-syncs-tiktok-statement-transactions —
// TiktokSettlementSync.tsx, Shopee's sync over TikTok's rows): on the Selesai segment only, signed in to the warehouse,
// *Sinkron ke toko* under the segments, a mark beside each row's date from one state read per page of Selesai rows, a
// checkbox on each syncable row with the sticky "Pilih semua (k) · Sinkronkan (n)" bar, a row's own Sinkronkan in its
// detail, the confirm, the answer in place; signed out, one line saying where to sign in. Untuk Dibayar shows none of it.
// ⚠ my reading: the sync's state (its shop picker and the memory it reads) mounts once Selesai has first listed — no
// list read from Seller Center, nothing to sync — and stays for the panel's life, so a pick is kept across the segments
// and periods as Shopee's is across its filters.
// Test ids: `swx-tiktok-settlement`, `-status` (+ `-settled|-toSettle`), `-period` (+ `-month|-week|-days30`), `-head`,
// `-count`, `-loading`, `-not-signed-in`, `-failed`, `-retry`, `-empty`, `-rows`, `-row-<transaction_id>` (+ `-toggle`,
// `-date`, `-estimated`, `-amount`, `-badge`, `-words`, `-reason`, `-reference`), `-detail-<transaction_id>` (+
// `-field-reference|type|placed|settled|estimated|reason|earning|fees|amount|order`, a copy inside one + `-copy`),
// `-more`, `-more-failed`.

export function TiktokSettlementList({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const [view, setView] = useState<TiktokSettlementView>("settled");
  const [period, setPeriod] = useState<SettlementPeriod>("month");
  const ask = tiktokSettlementAskOf(view, period);

  // The cursors of the pages "Muat Lagi" asked, for THIS ask — another tab or period starts over.
  const askKey = tiktokSettlementAskKey(ask);
  const [cursors, setCursors] = useState<string[]>([]);
  const [cursorsFor, setCursorsFor] = useState(askKey);
  if (cursorsFor !== askKey) {
    setCursorsFor(askKey);
    setCursors([]);
  }

  const pages = useTiktokSettlementPages(ask, cursors, active);
  const state = settlementListStateOf(pages);
  const total = pages[0]?.data?.total;

  // The sync — Selesai only: its rows per page as read (a kept Untuk Dibayar page, drawn while Selesai reads, is never
  // asked about), mounted once Selesai has listed (see above).
  const { identity } = useAuth();
  const settled = view === "settled";
  const rowPages = settled
    ? pages.map((page) => (page.data?.settlements ?? []).filter((row) => row.status === SettlementStatus.SETTLED)).filter((rows) => rows.length > 0)
    : [];
  const [syncOpened, setSyncOpened] = useState(false);
  if (!syncOpened && identity && settled && state.kind === "listed") {
    setSyncOpened(true);
  }
  const titleOf = (row: TiktokSettlement) => typeText(row, t);

  const more = () => {
    if (state.kind !== "listed") {
      return;
    }

    if (state.moreFailed) {
      // The page that did not read is asked once more.
      void pages[pages.length - 1]?.refetch();
    } else if (state.next !== undefined) {
      setCursors([...cursors, state.next]);
    }
  };

  const body = (
    <Stack gap="card" data-testid="swx-tiktok-settlement" data-status={view} data-period={period}>
      <SegmentGroup.Root
        value={view}
        // Ark emits null when the chosen segment is clicked again — a list has no "off", so that is ignored.
        onValueChange={(e) => setView((e.value as TiktokSettlementView | null) ?? view)}
        aria-label={t("swx:panel.tiktokSettlement.status.label")}
        w="full"
        data-testid="swx-tiktok-settlement-status"
      >
        <SegmentGroup.Indicator />
        {TIKTOK_SETTLEMENT_VIEWS.map((v) => (
          <SegmentGroup.Item key={v} value={v} flex="1" justifyContent="center" data-testid={`swx-tiktok-settlement-status-${v}`}>
            <SegmentGroup.ItemText>{viewName(v, t)}</SegmentGroup.ItemText>
            <SegmentGroup.ItemHiddenInput />
          </SegmentGroup.Item>
        ))}
      </SegmentGroup.Root>

      <SegmentGroup.Root
        value={period}
        onValueChange={(e) => setPeriod((e.value as SettlementPeriod | null) ?? period)}
        aria-label={t("swx:panel.settlement.period.label")}
        size="xs"
        w="full"
        data-testid="swx-tiktok-settlement-period"
      >
        <SegmentGroup.Indicator />
        {SETTLEMENT_PERIODS.map((p) => (
          <SegmentGroup.Item key={p} value={p} flex="1" justifyContent="center" data-testid={`swx-tiktok-settlement-period-${p}`}>
            <SegmentGroup.ItemText>{periodName(p, t)}</SegmentGroup.ItemText>
            <SegmentGroup.ItemHiddenInput />
          </SegmentGroup.Item>
        ))}
      </SegmentGroup.Root>

      {/* The shop the Selesai rows sync into — or, signed out of the warehouse, the line saying where to sign in. */}
      {settled && <TiktokSyncShopField />}

      <HStack justify="space-between" gap="2" data-testid="swx-tiktok-settlement-head">
        <Text fontSize="md" fontWeight="bold" truncate>
          {t("swx:panel.tiktokSettlement.title")}
        </Text>
        {state.kind === "listed" && state.rows.length > 0 && total !== undefined && (
          <Text fontSize="sm" color="fg.muted" flexShrink={0} data-testid="swx-tiktok-settlement-count">
            {t("swx:panel.tiktokSettlement.count", { n: total })}
          </Text>
        )}
      </HStack>

      {state.kind === "loading" && (
        <Flex justify="center" align="center" gap="2" py="section" color="fg.muted" data-testid="swx-tiktok-settlement-loading">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("swx:panel.tiktokSettlement.loading")}</Text>
        </Flex>
      )}

      {state.kind === "not-signed-in" && (
        <EmptyHint
          icon={LogIn}
          title={t("swx:panel.tiktok.list.notSignedIn.title")}
          description={t("swx:panel.tiktokSettlement.notSignedIn")}
          testId="swx-tiktok-settlement-not-signed-in"
        />
      )}

      {state.kind === "failed" && (
        <EmptyHint
          icon={CloudOff}
          title={t("swx:panel.tiktokSettlement.failed.title")}
          description={t("swx:panel.tiktokSettlement.failed.description")}
          action={
            <Button variant="outline" onClick={() => void pages[0]?.refetch()} data-testid="swx-tiktok-settlement-retry">
              <Icon as={RotateCw} boxSize="4" />
              {t("swx:panel.list.failed.retry")}
            </Button>
          }
          testId="swx-tiktok-settlement-failed"
        />
      )}

      {state.kind === "listed" && state.rows.length === 0 && state.next === undefined && !state.loadingMore && !state.moreFailed && (
        <EmptyHint
          icon={Inbox}
          title={t("swx:panel.tiktokSettlement.empty.title")}
          description={t("swx:panel.tiktokSettlement.empty.description")}
          testId="swx-tiktok-settlement-empty"
        />
      )}

      {settled && state.kind === "listed" && state.rows.length > 0 && <TiktokSyncBar titleOf={titleOf} />}

      {state.kind === "listed" && state.rows.length > 0 && (
        <RefreshOverlay busy={state.refreshing}>
          <Stack gap="2" data-testid="swx-tiktok-settlement-rows">
            {state.rows.map((row, i) => (
              <TiktokSettlementRow key={`${row.transactionId}-${i}`} row={row} />
            ))}
          </Stack>
        </RefreshOverlay>
      )}

      {state.kind === "listed" && state.moreFailed && (
        <Text fontSize="sm" color="fg.error" textAlign="center" data-testid="swx-tiktok-settlement-more-failed">
          {t("swx:panel.settlement.moreFailed")}
        </Text>
      )}

      {state.kind === "listed" && (state.next !== undefined || state.loadingMore || state.moreFailed) && (
        <Button variant="outline" alignSelf="center" loading={state.loadingMore} onClick={more} data-testid="swx-tiktok-settlement-more">
          {t("swx:panel.settlement.more")}
        </Button>
      )}

      <TiktokSyncConfirm titleOf={titleOf} amountOf={(row) => amountText(row.amount, t)} />
    </Stack>
  );

  // Signed in (and Selesai listed once), the sync's state wraps the list; signed out the list draws as it did, every
  // sync part drawing nothing but Selesai's one line.
  return identity && syncOpened ? <TiktokSyncScope rowPages={rowPages}>{body}</TiktokSyncScope> : body;
}

/** A segment's name — each key written out, so the extension's keys test sees it. */
function viewName(view: TiktokSettlementView, t: TFunction): string {
  return view === "toSettle" ? t("swx:panel.tiktokSettlement.status.toSettle") : t("swx:panel.tiktokSettlement.status.settled");
}

/** A period's name — Shopee's own words for the same buttons, each key written out. */
function periodName(period: SettlementPeriod, t: TFunction): string {
  switch (period) {
    case "week":
      return t("swx:panel.settlement.period.week");
    case "days30":
      return t("swx:panel.settlement.period.days30");
    default:
      return t("swx:panel.settlement.period.month");
  }
}

/** The row's badge: the page's words for its type (Indonesian in both languages); else its type's number. */
function labelText(row: TiktokSettlement, t: TFunction): string {
  return row.label !== "" ? row.label : t("swx:panel.settlement.type.other", { type: row.tradeType });
}

/** An amount as the panel writes it — signed "+Rp" / "−Rp"; none → the panel's missing word. */
function amountText(amount: number | undefined, t: TFunction): string {
  return amount === undefined ? t("swx:panel.order.missing") : formatSignedRupiah(amount);
}

/** An adjustment's words beside its badge — none on an order row. */
function wordsOf(row: TiktokSettlement): string | undefined {
  return row.tradeType === TRADE_TYPE_ORDER ? undefined : adjustmentWordsOf(row);
}

/** What a row is, as its detail's Tipe says it: the badge, and an adjustment's words after it — also its title in the
 *  sync's confirm and answer. */
function typeText(row: TiktokSettlement, t: TFunction): string {
  const words = wordsOf(row);

  return words === undefined ? labelText(row, t) : `${labelText(row, t)} · ${words}`;
}

/** One row: tapping it (anywhere but a copy) opens its detail under it, and again closes it. */
function TiktokSettlementRow({ row }: { row: TiktokSettlement }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = `swx-tiktok-settlement-row-${row.transactionId}`;
  const detailId = `swx-tiktok-settlement-detail-${row.transactionId}`;
  const estimated = isEstimated(row);
  const words = wordsOf(row);
  const reason = estimated ? toSettleReasonWordsOf(row.toSettleReason) : undefined;

  // The keyboard's press of the row itself — a key on a copy inside it is the copy's.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      setOpen(!open);
    }
  };

  return (
    <Box
      borderWidth="1px"
      borderColor="border"
      rounded="l2"
      px="3"
      py="2.5"
      bg="bg.panel"
      data-testid={id}
      data-status={estimated ? "toSettle" : "settled"}
      data-open={open}
    >
      {/* A syncable Selesai row's checkbox sits BESIDE the row's toggle, never in it: a tick never opens the detail. */}
      <HStack gap="2.5" align="start">
        <TiktokRowSyncCheck row={row} title={typeText(row, t)} />
        <Stack
          gap="1"
          flex="1"
          minW="0"
          role="button"
          tabIndex={0}
          aria-expanded={open}
          aria-controls={detailId}
          cursor="pointer"
          rounded="l1"
          focusVisibleRing="outside"
          onClick={() => setOpen(!open)}
          onKeyDown={onKey}
          data-testid={`${id}-toggle`}
        >
          <HStack justify="space-between" gap="2" align="start">
            <HStack gap="2" minW="0">
              <Text fontSize="xs" color="fg.muted" flexShrink={0} data-testid={`${id}-date`} title={formatUnixDateTimeShortHover(tiktokRowDateOf(row))}>
                {formatUnixDateTimeShort(tiktokRowDateOf(row) ?? 0n)}
              </Text>
              {/* Where it stands in our settlement — none on a syncable row (its checkbox says it). */}
              <TiktokRowSyncMark id={row.transactionId} />
            </HStack>
            <HStack gap="1.5" flexShrink={0}>
              {estimated && (
                <Text fontSize="xs" color="fg.muted" data-testid={`${id}-estimated`}>
                  {t("swx:panel.tiktokSettlement.estimated")}
                </Text>
              )}
              <Text fontSize="sm" fontWeight="bold" color={row.amount !== undefined ? "fg" : "fg.muted"} data-testid={`${id}-amount`}>
                {amountText(row.amount, t)}
              </Text>
            </HStack>
          </HStack>

          <HStack justify="space-between" gap="2" align="start">
            <HStack gap="2" minW="0" align="start">
              <Badge size="sm" variant="subtle" flexShrink={0} data-testid={`${id}-badge`}>
                {labelText(row, t)}
              </Badge>
              {words !== undefined && (
                <Text fontSize="sm" lineClamp={2} data-testid={`${id}-words`}>
                  {words}
                </Text>
              )}
            </HStack>
            <Icon as={open ? ChevronUp : ChevronDown} boxSize="4" color="fg.muted" flexShrink={0} mt="0.5" />
          </HStack>

          {reason !== undefined && (
            <Text fontSize="xs" color="fg.muted" truncate data-testid={`${id}-reason`}>
              {reason}
            </Text>
          )}

          {row.referenceId !== undefined && (
            <Box minW="0">
              <CopyText value={row.referenceId} mono fontSize="sm" testId={`${id}-reference`} />
            </Box>
          )}
        </Stack>
      </HStack>

      {open && <TiktokSettlementDetail row={row} id={detailId} reason={reason} />}
    </Box>
  );
}

/** A row's detail, as the page's *Lihat detailnya* names it: the ID, the type, the dates, why it waits, *Pendapatan*,
 *  *Biaya*, the settlement amount and the order number when set. */
function TiktokSettlementDetail({ row, id, reason }: { row: TiktokSettlement; id: string; reason?: string }) {
  const { t } = useTranslation();
  const estimated = isEstimated(row);
  const type = typeText(row, t);

  return (
    <Stack id={id} gap="1.5" mt="2.5" pt="2.5" borderTopWidth="1px" borderColor="border" data-testid={id}>
      {row.referenceId !== undefined && (
        <DetailField id={id} field="reference" label={t("swx:panel.tiktokSettlement.detail.reference")}>
          <CopyText value={row.referenceId} mono fontSize="sm" testId={`${id}-field-reference-copy`} />
        </DetailField>
      )}
      <DetailField id={id} field="type" label={t("swx:panel.tiktokSettlement.detail.type")}>
        {type}
      </DetailField>
      {row.placedAt !== undefined && (
        <DetailField id={id} field="placed" label={t("swx:panel.tiktokSettlement.detail.placed")} title={formatUnixDateTimeShortHover(row.placedAt)}>
          {formatUnixDateTimeShort(row.placedAt)}
        </DetailField>
      )}
      {!estimated && row.settledAt !== undefined && (
        <DetailField id={id} field="settled" label={t("swx:panel.tiktokSettlement.detail.settled")} title={formatUnixDateTimeShortHover(row.settledAt)}>
          {formatUnixDateTimeShort(row.settledAt)}
        </DetailField>
      )}
      {estimated && row.estimatedSettleAt !== undefined && (
        <DetailField id={id} field="estimated" label={t("swx:panel.tiktokSettlement.detail.estimated")} title={formatUnixDateTimeShortHover(row.estimatedSettleAt)}>
          {formatUnixDateTimeShort(row.estimatedSettleAt)}
        </DetailField>
      )}
      {reason !== undefined && (
        <DetailField id={id} field="reason" label={t("swx:panel.tiktokSettlement.detail.reason")}>
          {reason}
        </DetailField>
      )}
      <DetailField id={id} field="earning" label={t("swx:panel.tiktokSettlement.detail.earning")}>
        {amountText(row.earning, t)}
      </DetailField>
      <DetailField id={id} field="fees" label={t("swx:panel.tiktokSettlement.detail.fees")}>
        {amountText(row.fees, t)}
      </DetailField>
      <DetailField
        id={id}
        field="amount"
        label={estimated ? t("swx:panel.tiktokSettlement.detail.estimatedAmount") : t("swx:panel.tiktokSettlement.detail.amount")}
      >
        {amountText(row.amount, t)}
      </DetailField>
      {row.orderId !== undefined && (
        <DetailField id={id} field="order" label={t("swx:panel.tiktokSettlement.detail.order")}>
          <CopyText value={row.orderId} mono fontSize="sm" testId={`${id}-field-order-copy`} />
        </DetailField>
      )}
      {/* A syncable Selesai row's own Sinkronkan, and its answer (TiktokSettlementSync.tsx). */}
      <TiktokDetailSync row={row} titleOf={(r) => typeText(r, t)} />
    </Stack>
  );
}
