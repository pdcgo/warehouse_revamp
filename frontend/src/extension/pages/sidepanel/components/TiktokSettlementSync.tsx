import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { Alert, Badge, Box, Button, Checkbox, Field, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { RefreshCw, RotateCw } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../../api/clients";
import { ConfirmDialog } from "../../../../components/feedback/ConfirmDialog";
import { ShopSelect } from "../../../../components/pickers/ShopSelect";
import { useAuth } from "../../../../features/auth/AuthContext";
import { useShopOptions } from "../../../../features/shops/queries";
import type { TiktokSettlement } from "../../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { useShopPick } from "../shopMemory";
import { syncMarkText, syncRefusalText } from "../syncWords";
import { canSendTiktokRow, tiktokSyncMarksOf, tiktokSyncOutcomeOf, tiktokSyncableRowsOf } from "../tiktokSync";
import { useTiktokStatementSync, useTiktokSyncStates } from "../tiktokSyncQueries";
import type { SyncMark, SyncOutcome } from "../walletSync";
import { RememberedShopHint } from "./RememberedShopHint";
import { usePushTeam } from "./TeamField";

// TIKTOK'S SELESAI ROWS SYNC TO OUR SETTLEMENT, BY HAND (the-extension-syncs-tiktok-statement-transactions,
// docs/business/settlement/settlement_importer_decision.md: "exactly as Shopee's wallet transactions are synced"; the
// panel's half is the-panel-also-reads-tiktok-shop's step 5 — "Sinkron ke toko over the team's TikTok shops (remembered
// per TikTok shop, #307's key), the marks, a row's Sinkronkan, checkboxes + Sinkronkan (n) — exactly as Shopee's tab; an
// Untuk Dibayar row is never offered"). Shopee's WalletSync.tsx, its every rule, over TikTok's rows and the importer's
// TikTok pair (TiktokStatementSync / TiktokStatementSyncState, tiktokSyncQueries.ts) — its marks' and refusals' words
// (syncWords.ts), its keys where the words are the same:
//   the shop      *Sinkron ke toko* at the top of the Selesai segment — the web app's ShopSelect, the TikTok shops the
//                 person may write on in the panel's team, starting on their pick, else the shop remembered for the
//                 open TikTok shop (`swx.shopMemory.tiktok.shop:<seller_id>`, #307's key — its *Diingat untuk* hint),
//                 else the team's ONLY one, else none (../shopMemory.ts — SendCard's TikTok picker's own start); nothing
//                 picked → a hint, no mark, no checkbox, no bar, a detail's Sinkronkan held
//   the marks     ONE state read per page of Selesai rows on screen: Sudah di San, Sudah lewat impor file, Belum
//                 dipetakan beside the row's date — none on a syncable row, which gets a checkbox
//   a failed read *Status sinkron tidak terbaca*, the app's words and Coba lagi; that page's rows unmarked and
//                 unselectable meanwhile (#284)
//   the picks     the checkboxes and #274's sticky bar — Pilih semua (k), Sinkronkan (n)
//   one row       a syncable row's detail carries its own Sinkronkan
//   the act       the confirm naming the shop and the count, listing each row's title, ID and amount; then each ORDER
//                 row's affiliate commission read through the service worker (ExtractSettlementDetail), then
//                 TiktokStatementSync; the answer in place, the ticks cleared, the marks read again. ⚠ my spec: a
//                 commission that cannot be read sends NOTHING — the answer says so in the app's words, with Coba lagi
//                 (the same rows again), the ticks kept
// Mounted by TiktokSettlementList.tsx on its Selesai segment only — an Untuk Dibayar row is never asked about nor
// offered. Signed out of the warehouse: one line saying to sign in on Pesanan (Shopee's words); a person whose panel team
// they may not sync in (a warehouse role) sees none of it.
// Test ids: `swx-tiktok-settlement-sync-shop` (`data-shop-id`), `-sync-remembered`, `-sync-pick-shop`,
// `-sync-signed-out`, `-sync-state-failed` (+ `-error`), `-sync-state-retry`, `-sync-mark-<id>` (`data-state`),
// `-sync-check-<id>`, `-sync-bar`, `-sync-all`, `swx-tiktok-settlement-sync` (the bar's button), `-sync-one-<id>`
// (+ `-hint`), `-sync-confirm` (`data-count`, `data-shop`; `-message`, `-row-<id>` + `-reference`), `-sync-result`
// (`data-posted`, `data-already`, `data-refused`, or `data-state="failed"`), `-sync-posted`, `-sync-already`,
// `-sync-refused-<id>` (`data-why`), `-sync-unsent`, `-sync-failed`, `-sync-commission-failed` (+ `-error`),
// `-sync-commission-retry` — each prefixed `swx-tiktok-settlement`.

const ID = "swx-tiktok-settlement-sync";

/** Where a sync was asked: the bar (`null`), or one row's detail (its id) — where its answer is said. */
type SyncFrom = string | null;

/** What the last sync came to: the outcome per row (plus the rows a later call never sent); a sync call that failed;
 *  or the commissions that could not be read — the read's own failure, or how many order rows it gave none for. */
type TiktokSyncAnswer =
  | { from: SyncFrom; rows: TiktokSettlement[]; outcome: SyncOutcome<TiktokSettlement>; unsent: TiktokSettlement[]; unsentError: string }
  | { from: SyncFrom; rows: TiktokSettlement[]; failed: string }
  | { from: SyncFrom; rows: TiktokSettlement[]; commission: { error: string | undefined; missing: number } };

interface TiktokSyncValue {
  teamId: bigint;
  /** The shop it syncs into — 0n while none is picked. */
  shopId: bigint;
  shopName: string;
  onShop: (shopId: bigint) => void;
  /** The open TikTok shop's name while the picker shows the shop remembered for it (the hint's words). */
  rememberedFor: string | undefined;
  marks: Readonly<Record<string, SyncMark>>;
  /** The app's words for why a page's state read failed — `null` while none has. */
  stateFailed: string | null;
  /** The rows of the pages whose state read failed: unmarked, unselectable, their own Sinkronkan held. */
  unread: ReadonlySet<string>;
  reread: () => void;
  rereading: boolean;
  /** The rows on screen a person may tick — syncable Selesai rows, each once, in order. */
  offered: TiktokSettlement[];
  picked: ReadonlySet<string>;
  tick: (id: string, on: boolean) => void;
  pickAll: (on: boolean) => void;
  asking: { rows: TiktokSettlement[]; from: SyncFrom } | null;
  ask: (rows: TiktokSettlement[], from: SyncFrom) => void;
  close: () => void;
  confirm: () => Promise<void>;
  /** Coba lagi on a commission that could not be read: the same rows, from the same place, without asking again. */
  retry: () => void;
  answer: TiktokSyncAnswer | null;
  /** Where the sync on its way was asked from — `undefined` while none is. */
  running: SyncFrom | undefined;
}

const TiktokSyncContext = createContext<TiktokSyncValue | null>(null);

function useTiktokSyncValue(): TiktokSyncValue | null {
  return useContext(TiktokSyncContext);
}

/**
 * THE SYNC'S STATE around the TikTok list (mounted only while someone is signed in to the warehouse): the shop, the
 * marks of the Selesai rows on screen (`rowPages` — one state read per page), the ticks, the confirm, the last answer.
 * A person who may not sync in the panel's team gets no scope: the list draws as it did.
 */
export function TiktokSyncScope({ rowPages, children }: { rowPages: readonly (readonly TiktokSettlement[])[]; children: ReactNode }) {
  const teamId = usePushTeam();

  // The same read ShopSelect makes for `writable`, its TikTok shops — and SendCard's TikTok start (../shopMemory.ts).
  const shops = useShopOptions({ teamId, writable: true, status: "open" });
  const tiktok = (shops.data ?? []).filter((shop) => shop.marketplace === Marketplace.TIKTOK);
  const shopPick = useShopPick(tiktok, teamId.toString());
  const shopId = shopPick.shopId;
  const shopName = tiktok.find((shop) => shop.id === shopId)?.name ?? "";

  const states = useTiktokSyncStates(teamId, shopId, rowPages);
  // A page whose state read FAILED marks nothing — not even what an earlier read of it answered (#284).
  const failed = shopId > 0n ? states.filter((state) => state.isError) : [];
  const marks = shopId > 0n ? tiktokSyncMarksOf(states.map((state) => (state.isError ? undefined : state.data))) : {};
  const unread = new Set(
    rowPages
      .flatMap((rows, i) => (shopId > 0n && states[i]?.isError ? rows : []))
      .map((row) => row.transactionId)
      .filter((id) => marks[id] === undefined),
  );
  const offered = tiktokSyncableRowsOf(rowPages.flat(), marks);

  // The ticks, by TikTok's id — another team or shop is another set of marks: they start over.
  const scopeKey = `${teamId}:${shopId}`;
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [pickedFor, setPickedFor] = useState(scopeKey);
  if (pickedFor !== scopeKey) {
    setPickedFor(scopeKey);
    setPicked(new Set());
  }

  const sync = useTiktokStatementSync();
  const [asking, setAsking] = useState<{ rows: TiktokSettlement[]; from: SyncFrom } | null>(null);
  const [answer, setAnswer] = useState<TiktokSyncAnswer | null>(null);
  const [running, setRunning] = useState<SyncFrom | undefined>(undefined);

  const tick = (id: string, on: boolean) => {
    const next = new Set(picked);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setPicked(next);
  };

  // The sync of `rows`, said where it was asked. A commission that could not be read sent nothing: said so, the ticks
  // kept. A failed call is said too, the ticks kept for another try. An answered call clears them — the rows it
  // recorded lose their checkbox once the marks have read again.
  const run = async (rows: TiktokSettlement[], from: SyncFrom) => {
    if (rows.length === 0 || shopId === 0n) {
      return;
    }

    setRunning(from);
    try {
      const done = await sync.mutateAsync({ teamId, shopId, rows });

      if (done.kind === "commission") {
        setAnswer({ from, rows, commission: { error: done.missing.length > 0 ? undefined : rpcError(done.error), missing: done.missing.length } });

        return;
      }

      const sent = rows.filter((row) => !done.unsent.includes(row));
      setAnswer({ from, rows, outcome: tiktokSyncOutcomeOf(sent, done.results), unsent: done.unsent, unsentError: done.error === undefined ? "" : rpcError(done.error) });
      setPicked(new Set(done.unsent.map((row) => row.transactionId)));
    } catch (err) {
      setAnswer({ from, rows, failed: rpcError(err) });
    } finally {
      setRunning(undefined);
    }
  };

  const value: TiktokSyncValue | null =
    teamId > 0n
      ? {
          teamId,
          shopId,
          shopName,
          onShop: shopPick.onPick,
          rememberedFor: shopPick.rememberedFor,
          marks,
          stateFailed: failed.length > 0 ? rpcError(failed[0]!.error) : null,
          unread,
          reread: () => {
            for (const state of failed) {
              void state.refetch();
            }
          },
          rereading: failed.some((state) => state.isFetching),
          offered,
          picked,
          tick,
          pickAll: (on) => setPicked(on ? new Set(offered.map((row) => row.transactionId)) : new Set()),
          asking,
          ask: (rows, from) => setAsking({ rows, from }),
          close: () => setAsking(null),
          confirm: async () => {
            if (asking !== null) {
              await run(asking.rows, asking.from);
            }
          },
          retry: () => {
            if (answer !== null && "commission" in answer) {
              void run(answer.rows, answer.from);
            }
          },
          answer,
          running,
        }
      : null;

  return <TiktokSyncContext.Provider value={value}>{children}</TiktokSyncContext.Provider>;
}

/** THE SHOP, at the top of the Selesai segment — or, signed out of the warehouse, the one line saying where to sign in
 *  (Shopee's words). Nothing for a person who may not sync here. Under the picker, while a state read has failed, the
 *  alert saying so with Coba lagi. */
export function TiktokSyncShopField() {
  const { t } = useTranslation();
  const { identity, ready } = useAuth();
  const sync = useTiktokSyncValue();

  if (!identity) {
    return ready ? (
      <Text fontSize="sm" color="fg.muted" data-testid={`${ID}-signed-out`}>
        {t("swx:panel.sync.signedOut")}
      </Text>
    ) : null;
  }

  if (sync === null) {
    return null;
  }

  return (
    <Field.Root>
      <Field.Label>{t("swx:panel.sync.shop")}</Field.Label>
      <Box w="full" data-testid={`${ID}-shop`} data-shop-id={sync.shopId.toString()}>
        <ShopSelect
          teamId={sync.teamId}
          writable
          marketplace={Marketplace.TIKTOK}
          value={sync.shopId}
          placeholder={t("swx:panel.tiktokSettlement.sync.pickShop")}
          disabled={sync.running !== undefined}
          onChange={sync.onShop}
        />
      </Box>
      {sync.rememberedFor !== undefined && <RememberedShopHint username={sync.rememberedFor} testId={`${ID}-remembered`} />}
      {sync.shopId === 0n && <Field.HelperText data-testid={`${ID}-pick-shop`}>{t("swx:panel.tiktokSettlement.sync.pickShopHint")}</Field.HelperText>}
      {sync.stateFailed !== null && (
        <Alert.Root status="error" alignItems="center" data-testid={`${ID}-state-failed`}>
          <Alert.Indicator />
          <Alert.Content minW="0">
            <Alert.Title>{t("swx:panel.sync.stateFailed")}</Alert.Title>
            <Alert.Description data-testid={`${ID}-state-failed-error`}>{sync.stateFailed}</Alert.Description>
          </Alert.Content>
          <Button size="xs" variant="outline" flexShrink={0} loading={sync.rereading} onClick={sync.reread} data-testid={`${ID}-state-retry`}>
            <Icon as={RotateCw} boxSize="3.5" />
            {t("swx:panel.sync.stateRetry")}
          </Button>
        </Alert.Root>
      )}
    </Field.Root>
  );
}

/** THE BAR over the rows while any Selesai row on screen is syncable — tick them all (or none), and Sinkronkan for the
 *  ticked ones, held at 0; sticky at the top while the rows scroll under it — then the last answer asked from it. */
export function TiktokSyncBar({ titleOf }: { titleOf: (row: TiktokSettlement) => string }) {
  const { t } = useTranslation();
  const sync = useTiktokSyncValue();

  if (sync === null) {
    return null;
  }

  const chosen = sync.offered.filter((row) => sync.picked.has(row.transactionId));

  return (
    <>
      {sync.offered.length > 0 && (
        <HStack
          position="sticky"
          top="0"
          zIndex="2"
          justify="space-between"
          gap="2"
          px="3"
          py="2"
          bg="bg.panel"
          borderWidth="1px"
          borderColor="border"
          rounded="l2"
          data-testid={`${ID}-bar`}
        >
          <Checkbox.Root
            checked={chosen.length === 0 ? false : chosen.length === sync.offered.length ? true : "indeterminate"}
            onCheckedChange={(e) => sync.pickAll(e.checked === true)}
            minW="0"
            data-testid={`${ID}-all`}
          >
            <Checkbox.HiddenInput />
            <Checkbox.Control />
            <Checkbox.Label fontSize="sm" truncate>
              {t("swx:panel.sync.all", { n: sync.offered.length })}
            </Checkbox.Label>
          </Checkbox.Root>
          <Button
            colorPalette="brand"
            flexShrink={0}
            disabled={chosen.length === 0}
            loading={sync.running === null}
            onClick={() => sync.ask(chosen, null)}
            data-testid={ID}
          >
            <Icon as={RefreshCw} boxSize="4" />
            {t("swx:panel.sync.buttonCount", { n: chosen.length })}
          </Button>
        </HStack>
      )}
      {sync.answer !== null && sync.answer.from === null && <TiktokSyncResult answer={sync.answer} titleOf={titleOf} />}
    </>
  );
}

/** A row's MARK beside its date — where it stands in our settlement for the picked shop; nothing for a syncable row,
 *  nor before the read answers. */
export function TiktokRowSyncMark({ id }: { id: string }) {
  const { t } = useTranslation();
  const sync = useTiktokSyncValue();
  const mark = sync?.marks[id];

  if (mark === undefined || mark === "syncable") {
    return null;
  }

  return (
    <Badge
      size="sm"
      variant="subtle"
      colorPalette={mark === "synced" ? "success" : mark === "not_mapped" ? "warning" : "gray"}
      flexShrink={0}
      data-testid={`${ID}-mark-${id}`}
      data-state={mark}
    >
      {syncMarkText(mark, t)}
    </Badge>
  );
}

/** A syncable row's CHECKBOX — beside the row's own toggle, so a tick never opens the detail. None on any other row. */
export function TiktokRowSyncCheck({ row, title }: { row: TiktokSettlement; title: string }) {
  const { t } = useTranslation();
  const sync = useTiktokSyncValue();

  if (sync === null || !sync.offered.some((offered) => offered.transactionId === row.transactionId)) {
    return null;
  }

  const id = row.transactionId;

  return (
    <Checkbox.Root checked={sync.picked.has(id)} onCheckedChange={(e) => sync.tick(id, e.checked === true)} flexShrink={0} mt="0.5" data-testid={`${ID}-check-${id}`}>
      <Checkbox.HiddenInput aria-label={t("swx:panel.sync.check", { title })} />
      <Checkbox.Control />
    </Checkbox.Root>
  );
}

/** A row's OWN Sinkronkan, at the foot of its detail — for a syncable Selesai row, that one row: the same confirm and
 *  sync, its answer said here. Held, with a hint, while no shop is picked or its page's state read failed; nothing on an
 *  Untuk Dibayar row, a row the panel cannot send or whose mark says it is not syncable, nor while its read is on its way. */
export function TiktokDetailSync({ row, titleOf }: { row: TiktokSettlement; titleOf: (row: TiktokSettlement) => string }) {
  const { t } = useTranslation();
  const sync = useTiktokSyncValue();

  if (sync === null || !canSendTiktokRow(row)) {
    return null;
  }

  const id = row.transactionId;
  const offered = sync.offered.some((o) => o.transactionId === id);
  const unread = sync.shopId > 0n && sync.unread.has(id);
  const held = sync.shopId === 0n || unread;
  const answer = sync.answer !== null && sync.answer.from === id ? sync.answer : null;

  if (!held && !offered && answer === null) {
    return null;
  }

  return (
    <Stack gap="2" pt="1">
      {(offered || held) && (
        <Stack gap="1" align="end">
          <Button
            size="xs"
            colorPalette="brand"
            disabled={held}
            loading={sync.running === id}
            onClick={() => sync.ask([row], id)}
            data-testid={`${ID}-one-${id}`}
          >
            <Icon as={RefreshCw} boxSize="3.5" />
            {t("swx:panel.sync.button")}
          </Button>
          {held && (
            <Text fontSize="xs" color="fg.muted" data-testid={`${ID}-one-${id}-hint`}>
              {sync.shopId === 0n ? t("swx:panel.tiktokSettlement.sync.pickShopFirst") : t("swx:panel.sync.stateFailed")}
            </Text>
          )}
        </Stack>
      )}
      {answer !== null && <TiktokSyncResult answer={answer} titleOf={titleOf} />}
    </Stack>
  );
}

/**
 * SYNC ASKS FIRST — Shopee's confirm: the shared ConfirmDialog in the main tone, a sentence naming the SHOP and how
 * many, then each row's title, its ID under it, and its amount; Batal / Sinkronkan (n).
 *
 *   Sinkronkan ke Penyelesaian
 *   2 transaksi akan dicatat di penyelesaian toko Melati TikTok.
 *   ┌ Pesanan                                    +Rp 85.000 ┐
 *   │ 500000000000000101                                    │
 *   │ Penyesuaian · Biaya iklan TikTok          −Rp 25.000 │
 *   └ ADJ000000000003 ──────────────────────────────────────┘
 *                                         [Batal] [Sinkronkan (2)]
 */
export function TiktokSyncConfirm({ titleOf, amountOf }: { titleOf: (row: TiktokSettlement) => string; amountOf: (row: TiktokSettlement) => string }) {
  const { t } = useTranslation();
  const sync = useTiktokSyncValue();
  const asking = sync?.asking ?? null;
  // What it asked last — kept while it closes, so it never empties as it fades.
  const [shown, setShown] = useState(asking);
  if (asking && asking !== shown) setShown(asking);

  if (sync === null || shown === null) {
    return null;
  }

  const n = shown.rows.length;

  return (
    <ConfirmDialog
      open={asking !== null}
      onOpenChange={(open) => {
        if (!open) sync.close();
      }}
      title={t("swx:panel.sync.title")}
      confirmLabel={shown.from === null ? t("swx:panel.sync.buttonCount", { n }) : t("swx:panel.sync.button")}
      destructive={false}
      onConfirm={sync.confirm}
    >
      <Stack gap="field" data-testid={`${ID}-confirm`} data-count={n} data-shop={sync.shopId.toString()}>
        <Text lineHeight="tall" data-testid={`${ID}-confirm-message`}>
          {n === 1 ? t("swx:panel.sync.confirmOne", { shop: sync.shopName }) : t("swx:panel.sync.confirmMany", { n, shop: sync.shopName })}
        </Text>

        <Box borderWidth="1px" borderRadius="l2" maxH="min(40dvh, 20rem)" layerStyle="scrollList" pe="0">
          {shown.rows.map((row) => (
            <HStack
              key={row.transactionId}
              justify="space-between"
              align="start"
              gap="3"
              px="3"
              py="2"
              borderBottomWidth="1px"
              _last={{ borderBottomWidth: "0" }}
              fontSize="sm"
              data-testid={`${ID}-confirm-row-${row.transactionId}`}
            >
              <Stack gap="0" minW="0">
                <Text lineClamp={2}>{titleOf(row)}</Text>
                {row.referenceId !== undefined && (
                  <Text fontSize="xs" color="fg.muted" fontFamily="mono" truncate data-testid={`${ID}-confirm-row-${row.transactionId}-reference`}>
                    {row.referenceId}
                  </Text>
                )}
              </Stack>
              <Text fontWeight="bold" flexShrink={0}>
                {amountOf(row)}
              </Text>
            </HStack>
          ))}
        </Box>
      </Stack>
    </ConfirmDialog>
  );
}

/**
 * THE ANSWER, IN PLACE — Shopee's: how many were recorded now, how many were there already, each one not recorded with
 * why (the importer's own words beside another shop's order and a failure), the rows a later call never sent; a failed
 * call says so with the app's words. ⚠ my spec: a commission that could not be read says so — the read's failure in the
 * app's words, or how many order rows TikTok gave no detail for — with Coba lagi, nothing sent.
 */
function TiktokSyncResult({ answer, titleOf }: { answer: TiktokSyncAnswer; titleOf: (row: TiktokSettlement) => string }) {
  const { t } = useTranslation();
  const sync = useTiktokSyncValue();

  if ("commission" in answer) {
    const { error, missing } = answer.commission;

    return (
      <Alert.Root status="error" alignItems="center" data-testid={`${ID}-commission-failed`}>
        <Alert.Indicator />
        <Alert.Content minW="0">
          <Alert.Title>{t("swx:panel.tiktokSettlement.sync.commissionFailed")}</Alert.Title>
          <Alert.Description data-testid={`${ID}-commission-failed-error`}>
            {error ?? t("swx:panel.tiktokSettlement.sync.commissionMissing", { n: missing })}
          </Alert.Description>
        </Alert.Content>
        <Button
          size="xs"
          variant="outline"
          flexShrink={0}
          loading={sync?.running === answer.from}
          disabled={sync?.running !== undefined}
          onClick={() => sync?.retry()}
          data-testid={`${ID}-commission-retry`}
        >
          <Icon as={RotateCw} boxSize="3.5" />
          {t("swx:panel.sync.stateRetry")}
        </Button>
      </Alert.Root>
    );
  }

  if ("failed" in answer) {
    return (
      <Alert.Root status="error" data-testid={`${ID}-result`} data-state="failed">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t("swx:panel.sync.failed")}</Alert.Title>
          <Alert.Description data-testid={`${ID}-failed`}>{answer.failed}</Alert.Description>
        </Alert.Content>
      </Alert.Root>
    );
  }

  const { posted, already, refused } = answer.outcome;
  const done = posted.length + already.length;
  const missed = refused.length + answer.unsent.length;

  return (
    <Alert.Root
      status={missed === 0 ? "success" : done === 0 ? "error" : "warning"}
      data-testid={`${ID}-result`}
      data-posted={posted.length}
      data-already={already.length}
      data-refused={refused.length}
    >
      <Alert.Indicator />
      <Alert.Content>
        {posted.length > 0 && <Alert.Title data-testid={`${ID}-posted`}>{t("swx:panel.sync.posted", { n: posted.length })}</Alert.Title>}
        {already.length > 0 && (
          <Text fontSize="sm" fontWeight="bold" data-testid={`${ID}-already`}>
            {t("swx:panel.sync.already", { n: already.length })}
          </Text>
        )}
        {refused.length > 0 && (
          <Stack gap="1" mt={done > 0 ? "1" : "0"}>
            <Text fontWeight="bold" fontSize="sm">
              {t("swx:panel.sync.refused", { n: refused.length })}
            </Text>
            {refused.map(({ row, why, message }) => (
              <Text key={row.transactionId} fontSize="sm" data-testid={`${ID}-refused-${row.transactionId}`} data-why={why}>
                <Box as="span" fontWeight="bold">
                  {titleOf(row)}
                </Box>
                {row.referenceId !== undefined && ` ${row.referenceId}`}
                {" — "}
                {syncRefusalText(why, message, t)}
              </Text>
            ))}
          </Stack>
        )}
        {answer.unsent.length > 0 && (
          <Text fontSize="sm" mt="1" data-testid={`${ID}-unsent`}>
            {t("swx:panel.sync.unsent", { n: answer.unsent.length, error: answer.unsentError })}
          </Text>
        )}
      </Alert.Content>
    </Alert.Root>
  );
}
