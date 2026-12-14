import { useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Box, Button, Flex, HStack, Icon, SegmentGroup, Spinner, Stack, Text } from "@chakra-ui/react";
import { ChevronDown, ChevronUp, CloudOff, Inbox, ListFilter, LogIn, RotateCw } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { CopyText } from "../../../../components/chrome/CopyText";
import { EmptyHint } from "../../../../components/feedback/EmptyHint";
import { RefreshOverlay } from "../../../../components/feedback/RefreshOverlay";
import { useAuth } from "../../../../features/auth/AuthContext";
import { SettlementFlow } from "../../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import type { ShopeeSettlement } from "../../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { formatUnixDateShort, formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../../lib/datetime";
import { formatRupiah, formatSignedRupiah } from "../../../../lib/money";
import type { SettlementPeriod } from "../../../shopee/settlement";
import type { WalletNote } from "../../../shopee/walletLabels";
import { useWalletPageFollow } from "../../../walletFilter/follow";
import { useSettlementPages } from "../queries";
import {
  SETTLEMENT_PERIODS,
  SETTLEMENT_VIEWS,
  noteLineOf,
  pageAskOf,
  settlementAskKey,
  settlementAskOf,
  settlementListStateOf,
  settlementNoteOf,
  signedAmountOf,
} from "../settlement";
import type { SettlementAsk, SettlementView } from "../settlement";
import { DetailSync, RowSyncCheck, RowSyncMark, SyncBar, SyncConfirm, SyncShopField, WalletSyncScope } from "./WalletSync";

// THE PENYELESAIAN TAB — Seller Centre's wallet, *Saldo Saya* (`/portal/finance/wallet/shopeepay`), its transactions as
// the page's table lists them (penyelesaian-lists-shopees-income, docs/technical/frontend/san_warehouse_extension_decision.md
// — its 🔄 *The source is the WALLET page*; owner: "the settlement for extension is form this page
// https://seller.shopee.co.id/portal/finance/wallet/shopeepay"), read through the service worker's
// `ShopeeSettlementService.ExtractSettlementList`:
//   a direction   Semua (the default) / Masuk / Keluar — the page's *Jenis Transaksi*
//   a period      Bulan Ini (the default — the page's *Dalam bulan ini*) / Minggu Ini / 30 Hari
//   a head        "Transaksi" and how many rows are shown (no totals — the page's come from another read)
//   a row each    the date and time, what it is — Shopee's title, in Shopee's words in both languages (the mapping's
//                 label: Shopee's own `txn_title` resolved, else its type's title — shopee/walletLabels.ts: "Penghasilan
//                 dari Pesanan #<order_sn>", "Penarikan", …), else its type —, a short muted line with the first
//                 labelled field of Shopee's note (else Shopee's adjustment reason, "Alasan Penyesuaian: …"; else the
//                 note's plain text; a JSON note is NEVER drawn raw), the order number (copy) and the buyer when it
//                 belongs to an order, the amount "+Rp" (in) / "−Rp" (out) in the panel's money format, uncoloured as
//                 every amount of the panel
//   its detail    tapping a row opens its detail in place, under it (tapping again closes it; the copies stay copies):
//                 No. Transaksi (copy), the title, the date and time, the amount, the order number (copy), buyer and
//                 product when set, every labelled field of the note in Shopee's words (the 🔄 *A transaction reads
//                 as Shopee's page shows it*; owner: "implement view") and Shopee's reason under "Alasan Penyesuaian"
//                 (the 🔄 *Shopee's own title and reason are read too*)
//   "Muat Lagi"   while Shopee answers a next cursor: the next 20 under the rows. A direction picked can leave a page with
//                 no row while Shopee has more: a line says so above "Muat Lagi" instead of the empty state
//   the states    loading · empty ("Belum ada transaksi") · not signed in to Seller Centre · failed (Coba Lagi)
// It READS ONLY WHILE ITS TAB IS PICKED (`active`) — never on the panel's open; picking it again reads again (rule 10),
// the rows kept on screen, dimmed, while they do; another direction or period keeps them dimmed until its own land.
// ON THE WALLET PAGE IT FOLLOWS THE PAGE'S FILTER (the 🔄 *On the wallet page, Penyelesaian follows the page's filter*;
// owner: "when i click "terapkan" in filter, settlement not refresh", A — walletFilter/follow.tsx): while Seller Centre's
// wallet page is the active tab, it reads with that page's own filter — its time and its types, verbatim — and again at
// each new list request the page makes (Terapkan, Atur Ulang, a date pick); its own direction and period hide meanwhile
// and a line says so, with the page's dates (WIB, the panel's short date); "Muat Lagi" pages with the page's filter. The
// page not having asked yet, or another active tab → its own filters, as above.
// IT SYNCS TO OUR SETTLEMENT, BY HAND (the-extension-syncs-shopee-wallet-transactions; owner: "sync is manual per item
// or per selected" — WalletSync.tsx): signed in to the warehouse, a shop picker at its top (the team's only Shopee shop
// the person may write on, by default), a mark per row from one state read per page of rows, a checkbox on each
// syncable row with a sticky "Pilih semua (k) · Sinkronkan (n)" bar, a row's own Sinkronkan in its detail, a confirm
// naming the shop and the count, then the answer in place and the marks read again; signed out, the list as above
// with one line saying where to sign in.
// Test ids: `swx-settlement-flow-all|in|out`, `swx-settlement-period` (+ `-month|-week|-days30`), `swx-settlement-rows`,
// `swx-settlement-row-<transaction_id>` (+ `-toggle`, `-amount`, `-order`, `-date`, `-label`, `-note`, `-buyer`),
// `swx-settlement-detail-<transaction_id>` (+ `-field-transaction|type|time|amount|order|buyer|product|reason|note` and
// `-field-<the note's key>`, e.g. `-field-free_sample_order_id`; a copy inside one + `-copy`), `swx-settlement-count`,
// `swx-settlement-more`, `swx-settlement-more-failed`, `swx-settlement-none-yet`, `swx-settlement-empty`,
// `swx-settlement-failed`, `swx-settlement-retry`, `swx-settlement-not-signed-in`, `swx-settlement-loading`,
// `swx-settlement-follows-page` (+ `-range`).

export function SettlementList({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const [view, setView] = useState<SettlementView>("all");
  const [period, setPeriod] = useState<SettlementPeriod>("month");
  // The wallet page's filter while that page is the active tab — `asking` while its tab has not answered yet.
  const follow = useWalletPageFollow();
  const ask = follow.kind === "page" ? pageAskOf(follow.note) : settlementAskOf(view, period);

  // The cursors of the pages "Muat Lagi" asked, for THIS ask — another direction, period or page filter starts over.
  const askKey = settlementAskKey(ask);
  const [cursors, setCursors] = useState<string[]>([]);
  const [cursorsFor, setCursorsFor] = useState(askKey);
  if (cursorsFor !== askKey) {
    setCursorsFor(askKey);
    setCursors([]);
  }

  // Nothing is read while the wallet tab is still asked for its filter: the read waits for the filter it will use.
  const pages = useSettlementPages(ask, cursors, active && follow.kind !== "asking");
  const state = settlementListStateOf(pages);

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

  // The pages' rows as they were read — the sync's marks are read once per page (WalletSync.tsx).
  const { identity } = useAuth();
  const rowPages = pages.map((page) => page.data?.settlements ?? []).filter((rows) => rows.length > 0);
  const titleOf = (row: ShopeeSettlement) => labelText(row, t);

  const body = (
    <Stack gap="card" data-testid="swx-settlement" data-flow={view} data-period={period} data-follows={follow.kind}>
      {/* The shop the sync goes to — or, signed out of the warehouse, the line saying where to sign in. */}
      <SyncShopField />

      {ask.page !== undefined && (
        <HStack gap="2" px="3" py="2" rounded="l2" bg="bg.muted" align="start" data-testid="swx-settlement-follows-page">
          <Icon as={ListFilter} boxSize="4" color="fg.muted" flexShrink={0} mt="0.5" />
          <Text fontSize="sm" flex="1" minW="0">
            {t("swx:panel.settlement.followsPage")}
          </Text>
          <Text fontSize="sm" color="fg.muted" flexShrink={0} data-testid="swx-settlement-follows-page-range">
            {pageRangeText(ask.page, t)}
          </Text>
        </HStack>
      )}

      {/* Its own direction and period — hidden while it follows the wallet page (and while it asks that page). */}
      {follow.kind === "own" && (
        <>
          <SegmentGroup.Root
            value={view}
            // Ark emits null when the chosen segment is clicked again — a list has no "off", so that is ignored.
            onValueChange={(e) => setView((e.value as SettlementView | null) ?? view)}
            aria-label={t("swx:panel.settlement.flow.label")}
            w="full"
            data-testid="swx-settlement-flow"
          >
            <SegmentGroup.Indicator />
            {SETTLEMENT_VIEWS.map((v) => (
              <SegmentGroup.Item key={v} value={v} flex="1" justifyContent="center" data-testid={`swx-settlement-flow-${v}`}>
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
            data-testid="swx-settlement-period"
          >
            <SegmentGroup.Indicator />
            {SETTLEMENT_PERIODS.map((p) => (
              <SegmentGroup.Item key={p} value={p} flex="1" justifyContent="center" data-testid={`swx-settlement-period-${p}`}>
                <SegmentGroup.ItemText>{periodName(p, t)}</SegmentGroup.ItemText>
                <SegmentGroup.ItemHiddenInput />
              </SegmentGroup.Item>
            ))}
          </SegmentGroup.Root>
        </>
      )}

      <HStack justify="space-between" gap="2" data-testid="swx-settlement-head">
        <Text fontSize="md" fontWeight="bold" truncate>
          {t("swx:panel.settlement.title")}
        </Text>
        {state.kind === "listed" && state.rows.length > 0 && (
          <Text fontSize="sm" color="fg.muted" flexShrink={0} data-testid="swx-settlement-count">
            {t("swx:panel.settlement.count", { n: state.rows.length })}
          </Text>
        )}
      </HStack>

      {state.kind === "loading" && (
        <Flex justify="center" align="center" gap="2" py="section" color="fg.muted" data-testid="swx-settlement-loading">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("swx:panel.settlement.loading")}</Text>
        </Flex>
      )}

      {state.kind === "not-signed-in" && (
        <EmptyHint
          icon={LogIn}
          title={t("swx:panel.list.notSignedIn.title")}
          description={t("swx:panel.settlement.notSignedIn")}
          testId="swx-settlement-not-signed-in"
        />
      )}

      {state.kind === "failed" && (
        <EmptyHint
          icon={CloudOff}
          title={t("swx:panel.settlement.failed.title")}
          description={t("swx:panel.settlement.failed.description")}
          action={
            <Button variant="outline" onClick={() => void pages[0]?.refetch()} data-testid="swx-settlement-retry">
              <Icon as={RotateCw} boxSize="4" />
              {t("swx:panel.list.failed.retry")}
            </Button>
          }
          testId="swx-settlement-failed"
        />
      )}

      {state.kind === "listed" && state.rows.length === 0 && state.next === undefined && !state.loadingMore && !state.moreFailed && (
        <EmptyHint
          icon={Inbox}
          title={t("swx:panel.settlement.empty.title")}
          description={t("swx:panel.settlement.empty.description")}
          testId="swx-settlement-empty"
        />
      )}

      {state.kind === "listed" && state.rows.length === 0 && (state.next !== undefined || state.loadingMore || state.moreFailed) && (
        <Text fontSize="sm" color="fg.muted" textAlign="center" data-testid="swx-settlement-none-yet">
          {t("swx:panel.settlement.noneYet")}
        </Text>
      )}

      {state.kind === "listed" && state.rows.length > 0 && <SyncBar titleOf={titleOf} />}

      {state.kind === "listed" && state.rows.length > 0 && (
        <RefreshOverlay busy={state.refreshing}>
          <Stack gap="2" data-testid="swx-settlement-rows">
            {state.rows.map((row, i) => (
              <SettlementRow key={`${row.transactionId}-${i}`} row={row} />
            ))}
          </Stack>
        </RefreshOverlay>
      )}

      {state.kind === "listed" && state.moreFailed && (
        <Text fontSize="sm" color="fg.error" textAlign="center" data-testid="swx-settlement-more-failed">
          {t("swx:panel.settlement.moreFailed")}
        </Text>
      )}

      {state.kind === "listed" && (state.next !== undefined || state.loadingMore || state.moreFailed) && (
        <Button variant="outline" alignSelf="center" loading={state.loadingMore} onClick={more} data-testid="swx-settlement-more">
          {t("swx:panel.settlement.more")}
        </Button>
      )}

      <SyncConfirm titleOf={titleOf} amountOf={(row) => amountText(row, t)} />
    </Stack>
  );

  // Signed in, the sync's state wraps the list (the shop, the marks, the ticks, the confirm, the answer); signed out
  // the list draws as it did, every sync part drawing nothing but the one line.
  return identity ? <WalletSyncScope rowPages={rowPages}>{body}</WalletSyncScope> : body;
}

/** A direction's name as the wallet page's Jenis Transaksi says it — each key written out, so the keys test sees it. */
function viewName(view: SettlementView, t: TFunction): string {
  switch (view) {
    case "in":
      return t("swx:panel.settlement.flow.in");
    case "out":
      return t("swx:panel.settlement.flow.out");
    default:
      return t("swx:panel.settlement.flow.all");
  }
}

/** The wallet page's dates as the line shows them — each end the panel's short date in WIB ("1 Des – 5 Des"), one date
 *  when both fall on the same day. */
function pageRangeText(page: NonNullable<SettlementAsk["page"]>, t: TFunction): string {
  const from = formatUnixDateShort(BigInt(page.beginTime));
  const to = formatUnixDateShort(BigInt(page.endTime));

  return from === to ? from : t("swx:panel.settlement.followsPageRange", { from, to });
}

/** A period's name — each key written out, so the extension's keys test sees it. */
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

/** What a transaction is: Shopee's title for its type (the mapping's label — Shopee's words in both languages); else
 *  its type's number, in the panel's language. */
function labelText(row: ShopeeSettlement, t: TFunction): string {
  return row.label !== "" ? row.label : t("swx:panel.settlement.type.other", { type: row.transactionType });
}

/** The amount as the panel writes it: "+Rp" in / "−Rp" out, bare when Shopee gave no direction; none → the panel's
 *  missing word. */
function amountText(row: ShopeeSettlement, t: TFunction): string {
  const signed = signedAmountOf(row);

  if (signed === undefined) {
    return t("swx:panel.order.missing");
  }

  return row.flow === SettlementFlow.UNSPECIFIED ? formatRupiah(signed) : formatSignedRupiah(signed);
}

/** One transaction: tapping it (anywhere but a copy) opens its detail under it, and again closes it. */
function SettlementRow({ row }: { row: ShopeeSettlement }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = `swx-settlement-row-${row.transactionId}`;
  const detailId = `swx-settlement-detail-${row.transactionId}`;
  const signed = signedAmountOf(row);
  const note = settlementNoteOf(row);
  const noteLine = noteLineOf(note, row.reason === undefined ? undefined : { label: t("swx:panel.settlement.detail.reason"), value: row.reason });

  // The keyboard's press of the row itself — a key on a copy inside it is the copy's.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      setOpen(!open);
    }
  };

  return (
    <Box borderWidth="1px" borderColor="border" rounded="l2" px="3" py="2.5" bg="bg.panel" data-testid={id} data-flow={row.flow} data-open={open}>
      {/* A syncable row's checkbox sits BESIDE the row's toggle, never in it: a tick never opens the detail. */}
      <HStack gap="2.5" align="start">
        <RowSyncCheck row={row} title={labelText(row, t)} />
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
              <Text fontSize="xs" color="fg.muted" flexShrink={0} data-testid={`${id}-date`} title={formatUnixDateTimeShortHover(row.createdAt)}>
                {formatUnixDateTimeShort(row.createdAt)}
              </Text>
              {/* Where it stands in our settlement — none on a syncable row (its checkbox says it). */}
              <RowSyncMark id={row.transactionId} />
            </HStack>
            <Text fontSize="sm" fontWeight="bold" flexShrink={0} color={signed !== undefined ? "fg" : "fg.muted"} data-testid={`${id}-amount`}>
              {amountText(row, t)}
            </Text>
          </HStack>

          <HStack justify="space-between" gap="2" align="start">
            <Text fontSize="sm" lineClamp={2} data-testid={`${id}-label`}>
              {labelText(row, t)}
            </Text>
            <Icon as={open ? ChevronUp : ChevronDown} boxSize="4" color="fg.muted" flexShrink={0} mt="0.5" />
          </HStack>

          {noteLine !== undefined && (
            <Text fontSize="xs" color="fg.muted" truncate data-testid={`${id}-note`}>
              {noteLine}
            </Text>
          )}

          {row.orderSn !== undefined && (
            <HStack justify="space-between" gap="2" minW="0">
              <Box minW="0">
                <CopyText value={row.orderSn} mono fontSize="sm" testId={`${id}-order`} />
              </Box>
              {row.buyerUsername !== undefined && (
                <Text fontSize="sm" color="fg.muted" truncate data-testid={`${id}-buyer`}>
                  {row.buyerUsername}
                </Text>
              )}
            </HStack>
          )}
        </Stack>
      </HStack>

      {open && <SettlementDetail row={row} note={note} id={detailId} titleOf={(r) => labelText(r, t)} />}
    </Box>
  );
}

/** A transaction's detail, as the wallet page's: No. Transaksi, the title, when, how much, the order, buyer and product
 *  when set, then the note's labelled fields in Shopee's words, Shopee's adjustment reason under *Alasan Penyesuaian*
 *  (Shopee's word in both languages) and the note's plain text under Catatan — never raw JSON. */
function SettlementDetail({
  row,
  note,
  id,
  titleOf,
}: {
  row: ShopeeSettlement;
  note: WalletNote;
  id: string;
  titleOf: (row: ShopeeSettlement) => string;
}) {
  const { t } = useTranslation();
  const product =
    row.productName === undefined
      ? undefined
      : row.itemCount !== undefined && row.itemCount > 1
        ? `${row.productName} ${t("swx:panel.list.more", { n: row.itemCount - 1 })}`
        : row.productName;

  return (
    <Stack id={id} gap="1.5" mt="2.5" pt="2.5" borderTopWidth="1px" borderColor="border" data-testid={id}>
      <DetailField id={id} field="transaction" label={t("swx:panel.settlement.detail.transaction")}>
        <CopyText value={row.transactionId} mono fontSize="sm" testId={`${id}-field-transaction-copy`} />
      </DetailField>
      <DetailField id={id} field="type" label={t("swx:panel.settlement.detail.type")}>
        {labelText(row, t)}
      </DetailField>
      <DetailField id={id} field="time" label={t("swx:panel.settlement.detail.time")} title={formatUnixDateTimeShortHover(row.createdAt)}>
        {formatUnixDateTimeShort(row.createdAt)}
      </DetailField>
      <DetailField id={id} field="amount" label={t("swx:panel.settlement.detail.amount")}>
        {amountText(row, t)}
      </DetailField>
      {row.orderSn !== undefined && (
        <DetailField id={id} field="order" label={t("swx:panel.settlement.detail.order")}>
          <CopyText value={row.orderSn} mono fontSize="sm" testId={`${id}-field-order-copy`} />
        </DetailField>
      )}
      {row.buyerUsername !== undefined && (
        <DetailField id={id} field="buyer" label={t("swx:panel.settlement.detail.buyer")}>
          {row.buyerUsername}
        </DetailField>
      )}
      {product !== undefined && (
        <DetailField id={id} field="product" label={t("swx:panel.settlement.detail.product")}>
          {product}
        </DetailField>
      )}
      {note.fields.map((f) => (
        <DetailField key={f.key} id={id} field={f.key} label={f.label}>
          <CopyText value={f.value} mono fontSize="sm" testId={`${id}-field-${f.key}-copy`} />
        </DetailField>
      ))}
      {row.reason !== undefined && (
        <DetailField id={id} field="reason" label={t("swx:panel.settlement.detail.reason")}>
          {row.reason}
        </DetailField>
      )}
      {note.text !== undefined && (
        <DetailField id={id} field="note" label={t("swx:panel.settlement.detail.note")}>
          {note.text}
        </DetailField>
      )}
      {/* A syncable row's own Sinkronkan, and its answer (WalletSync.tsx). */}
      <DetailSync row={row} titleOf={titleOf} />
    </Stack>
  );
}

/** One line of the detail: its label (muted, left) and its value (right, wrapping). TikTok's detail draws the same line
 *  (TiktokSettlementList.tsx). */
/** One label and its value in a row's detail; `title` is the value's hover (a date's full form past the 6-month line). */
export function DetailField({
  id,
  field,
  label,
  title,
  children,
}: {
  id: string;
  field: string;
  label: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <Flex justify="space-between" align="start" gap="3" data-testid={`${id}-field-${field}`}>
      <Text fontSize="xs" color="fg.muted" flexShrink={0} pt="0.5">
        {label}
      </Text>
      <Box fontSize="sm" textAlign="end" minW="0" wordBreak="break-word" title={title}>
        {children}
      </Box>
    </Flex>
  );
}
