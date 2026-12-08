import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { Alert, Badge, Box, Button, Checkbox, Field, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { RefreshCw, RotateCw } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../../api/clients";
import { ConfirmDialog } from "../../../../components/feedback/ConfirmDialog";
import { ShopSelect } from "../../../../components/pickers/ShopSelect";
import { useAuth } from "../../../../features/auth/AuthContext";
import { useShopOptions } from "../../../../features/shops/queries";
import type { ShopeeSettlement } from "../../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { useWalletSync, useWalletSyncStates } from "../queries";
import { useShopPick } from "../shopMemory";
import { canSendRow, syncMarksOf, syncOutcomeOf, syncableRowsOf } from "../walletSync";
import type { SyncMark, SyncOutcome, SyncRefusal } from "../walletSync";
import { RememberedShopHint } from "./RememberedShopHint";
import { usePushTeam } from "./TeamField";

// PENYELESAIAN SYNCS TO OUR SETTLEMENT, BY HAND (the-extension-syncs-shopee-wallet-transactions,
// docs/business/settlement/settlement_importer_decision.md; owner: "sync is manual per item or per selected") — the
// panel's half of it, over the tab's own list (SettlementList.tsx), through the app's own importer client
// (SettlementImporterService.ShopeeWalletSync / ShopeeWalletSyncState, pages/sidepanel/queries.ts):
//   the shop      a picker at the top of the tab — the web app's ShopSelect, the Shopee shops the person may write on,
//                 opening on the shop remembered for the detected Seller Centre shop, else the team's ONLY one (as
//                 Kirim's shop does — ../shopMemory.ts, a pick here remembered; `swx-shop-remembered-hint-sync` under a
//                 remembered start); nothing picked → no row is offered, each
//                 detail's Sinkronkan is held, and a hint says to pick one
//   the marks     ONE state read per page of rows on screen (never per row; again after a sync and whenever the rows,
//                 the pages or the shop change): a small mark per row — Sudah di San, Sudah lewat impor file, Belum
//                 dipetakan, Tidak dicatat — and none on a syncable row
//   a failed read the sync area says so, under the picker: "Status sinkron tidak terbaca", the app's words for the
//                 error and Coba lagi (that read once more); the rows of a page whose read failed stay unmarked, with
//                 no checkbox, and their detail's Sinkronkan is held saying the same — a read still on its way draws
//                 nothing, as before (#284; owner: "button singkronkan not showed")
//   the picks     a checkbox on each SYNCABLE row only, and while any row is, a bar sticky at the list's top: "Pilih
//                 semua (k)" (the syncable rows shown) and the primary "Sinkronkan (n)", held at 0 — #274's Jadikan
//                 Dikirim list, its pattern as it is
//   one row       a syncable row's detail carries its own Sinkronkan, for that one transaction
//   the act       a confirm naming the shop and the count (and listing the transactions), then ShopeeWalletSync — at
//                 most 200 a call (walletSync.ts `walletSyncLimits`) — then the answer said in place: under the bar for
//                 the bar, in the row's detail for that row's own — recorded now, in San already, and each one not
//                 recorded with why; the ticks clear and the marks read again
// It needs the warehouse sign-in and a selling team the person may sync in (the importer's roles — Kirim's): signed
// out, the tab lists as before with one line saying where to sign in; a person who may not sync sees none of it.
// Test ids: `swx-settlement-sync-shop`, `swx-settlement-sync-pick-shop`, `swx-settlement-sync-signed-out`,
// `swx-settlement-row-<id>-sync-state` (`data-state`), `swx-settlement-row-<id>-check` (`data-state="checked"`),
// `swx-settlement-sync-bar`, `swx-settlement-sync-all`, `swx-settlement-sync`, `swx-settlement-sync-one-<id>`
// (+ `swx-settlement-sync-one-<id>-hint`), `swx-settlement-sync-confirm` (`data-count`, `data-shop`; `-message`,
// `-row-<id>`; its buttons ConfirmDialog's `confirm-action` / `confirm-dismiss`), `swx-settlement-sync-result`
// (`data-posted`, `data-already`, `data-refused`, or `data-state="failed"`), `swx-settlement-sync-posted`,
// `swx-settlement-sync-already`, `swx-settlement-sync-refused-<id>` (`data-why`), `swx-settlement-sync-unsent`,
// `swx-settlement-sync-failed`, `swx-settlement-sync-state-failed` (+ `-error`), `swx-settlement-sync-state-retry`.

/** Where a sync was asked: the bar (`null`), or one row's detail (its transaction id) — where its answer is said. */
type SyncFrom = string | null;

/** What the last sync answered: the rows it took and the outcome per row (plus, when a later call failed after an
 *  earlier one answered, the rows it never sent and why) — or why the call failed. */
type SyncAnswer =
  | { from: SyncFrom; rows: ShopeeSettlement[]; outcome: SyncOutcome; unsent: ShopeeSettlement[]; unsentError: string }
  | { from: SyncFrom; rows: ShopeeSettlement[]; failed: string };

interface WalletSyncValue {
  teamId: bigint;
  /** The shop it syncs into — 0n while none is picked. */
  shopId: bigint;
  /** The picked shop's name, for the confirm ("" while unknown). */
  shopName: string;
  onShop: (shopId: bigint) => void;
  /** The detected Seller Centre shop's username while the picker shows the shop remembered for it (the hint's words). */
  rememberedFor: string | undefined;
  marks: Readonly<Record<string, SyncMark>>;
  /** The app's words for why a page's state read failed — `null` while none has (one still on its way included). */
  stateFailed: string | null;
  /** The rows of the pages whose state read failed: unmarked, with no checkbox; their own Sinkronkan held. */
  unread: ReadonlySet<string>;
  /** Coba lagi: each failed state read, once more. */
  reread: () => void;
  rereading: boolean;
  /** The rows on screen a person may tick — syncable, each once, in order. */
  offered: ShopeeSettlement[];
  picked: ReadonlySet<string>;
  tick: (id: string, on: boolean) => void;
  pickAll: (on: boolean) => void;
  asking: { rows: ShopeeSettlement[]; from: SyncFrom } | null;
  ask: (rows: ShopeeSettlement[], from: SyncFrom) => void;
  close: () => void;
  confirm: () => Promise<void>;
  answer: SyncAnswer | null;
  busy: boolean;
}

const WalletSyncContext = createContext<WalletSyncValue | null>(null);

/** The sync's state for the tab's parts — `null` while signed out or for a person who may not sync here. */
function useWalletSyncValue(): WalletSyncValue | null {
  return useContext(WalletSyncContext);
}

/**
 * THE SYNC'S STATE, around the tab's list (mounted only while someone is signed in to the warehouse — it reads the
 * team): the shop, the marks of the rows on screen (`rowPages` — one state read per page), the ticks, the confirm and
 * the last answer. A person who may not sync in the panel's team gets no scope: the list draws as it did.
 */
export function WalletSyncScope({ rowPages, children }: { rowPages: readonly (readonly ShopeeSettlement[])[]; children: ReactNode }) {
  const teamId = usePushTeam();

  // The SAME read ShopSelect makes for `writable` — one request, as Kirim's shop — and the same start as Kirim's: the
  // person's pick, else the shop remembered for the detected Seller Centre shop (when this list holds it), else the
  // team's ONLY one, else none; a pick here is remembered, and another team starts over (../shopMemory.ts, owner A).
  const shops = useShopOptions({ teamId, writable: true, status: "open" });
  const shopee = (shops.data ?? []).filter((shop) => shop.marketplace === Marketplace.SHOPEE);
  const shopPick = useShopPick(shopee, teamId.toString());
  const shopId = shopPick.shopId;
  const shopName = shopee.find((shop) => shop.id === shopId)?.name ?? "";

  const states = useWalletSyncStates(teamId, shopId, rowPages);
  // A page whose state read FAILED marks nothing — not even what an earlier read of it answered, so a sync's re-read
  // that fails leaves no stale mark to tick — and the sync area says so (#284). `states[i]` is `rowPages[i]`'s read.
  const failed = shopId > 0n ? states.filter((state) => state.isError) : [];
  const marks = shopId > 0n ? syncMarksOf(states.map((state) => (state.isError ? undefined : state.data))) : {};
  const unread = new Set(
    rowPages
      .flatMap((rows, i) => (shopId > 0n && states[i]?.isError ? rows : []))
      .map((row) => row.transactionId)
      .filter((id) => marks[id] === undefined),
  );
  const offered = syncableRowsOf(rowPages.flat(), marks);

  // The ticks, by Shopee's id — another team or shop is another set of marks: they start over.
  const scopeKey = `${teamId}:${shopId}`;
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [pickedFor, setPickedFor] = useState(scopeKey);
  if (pickedFor !== scopeKey) {
    setPickedFor(scopeKey);
    setPicked(new Set());
  }

  const sync = useWalletSync();
  const [asking, setAsking] = useState<{ rows: ShopeeSettlement[]; from: SyncFrom } | null>(null);
  const [answer, setAnswer] = useState<SyncAnswer | null>(null);

  const tick = (id: string, on: boolean) => {
    const next = new Set(picked);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setPicked(next);
  };

  // The confirm's yes. The dialog closes either way; a failed call is said in place too, the ticks kept for another
  // try. An answered call clears them — the rows it recorded lose their checkbox once the marks have read again.
  const confirm = async () => {
    const ask = asking;

    if (ask === null || ask.rows.length === 0 || shopId === 0n) {
      return;
    }

    try {
      const { results, unsent, error } = await sync.mutateAsync({ teamId, shopId, rows: ask.rows });
      const sent = ask.rows.filter((row) => !unsent.includes(row));

      setAnswer({ from: ask.from, rows: ask.rows, outcome: syncOutcomeOf(sent, results), unsent, unsentError: error === undefined ? "" : rpcError(error) });
      setPicked(new Set(unsent.map((row) => row.transactionId)));
    } catch (err) {
      setAnswer({ from: ask.from, rows: ask.rows, failed: rpcError(err) });
    }
  };

  const value: WalletSyncValue | null =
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
          confirm,
          answer,
          busy: sync.isPending,
        }
      : null;

  return <WalletSyncContext.Provider value={value}>{children}</WalletSyncContext.Provider>;
}

/** THE SHOP, at the top of the tab — or, signed out of the warehouse, the one line saying where to sign in. Nothing for
 *  a person who may not sync here, nor while the sign-in is still being checked. Under the picker, while a state read
 *  has failed, the alert saying so with Coba lagi (#284). */
export function SyncShopField() {
  const { t } = useTranslation();
  const { identity, ready } = useAuth();
  const sync = useWalletSyncValue();

  if (!identity) {
    return ready ? (
      <Text fontSize="sm" color="fg.muted" data-testid="swx-settlement-sync-signed-out">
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
      <Box w="full" data-testid="swx-settlement-sync-shop" data-shop-id={sync.shopId.toString()}>
        <ShopSelect
          teamId={sync.teamId}
          writable
          marketplace={Marketplace.SHOPEE}
          value={sync.shopId}
          placeholder={t("swx:panel.sync.pickShop")}
          disabled={sync.busy}
          onChange={sync.onShop}
        />
      </Box>
      {sync.rememberedFor !== undefined && (
        <RememberedShopHint username={sync.rememberedFor} testId="swx-shop-remembered-hint-sync" />
      )}
      {sync.shopId === 0n && (
        <Field.HelperText data-testid="swx-settlement-sync-pick-shop">{t("swx:panel.sync.pickShopHint")}</Field.HelperText>
      )}
      {sync.stateFailed !== null && (
        <Alert.Root status="error" alignItems="center" data-testid="swx-settlement-sync-state-failed">
          <Alert.Indicator />
          <Alert.Content minW="0">
            <Alert.Title>{t("swx:panel.sync.stateFailed")}</Alert.Title>
            <Alert.Description data-testid="swx-settlement-sync-state-failed-error">{sync.stateFailed}</Alert.Description>
          </Alert.Content>
          <Button
            size="xs"
            variant="outline"
            flexShrink={0}
            loading={sync.rereading}
            onClick={sync.reread}
            data-testid="swx-settlement-sync-state-retry"
          >
            <Icon as={RotateCw} boxSize="3.5" />
            {t("swx:panel.sync.stateRetry")}
          </Button>
        </Alert.Root>
      )}
    </Field.Root>
  );
}

/** THE BAR over the rows while any row on screen is syncable — tick them all (or none), and Sinkronkan for the ticked
 *  ones, held at 0; it stays at the top of the panel while the rows scroll under it — then, wherever it was asked from
 *  the bar, the last answer under it. */
export function SyncBar({ titleOf }: { titleOf: (row: ShopeeSettlement) => string }) {
  const { t } = useTranslation();
  const sync = useWalletSyncValue();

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
          data-testid="swx-settlement-sync-bar"
        >
          <Checkbox.Root
            checked={chosen.length === 0 ? false : chosen.length === sync.offered.length ? true : "indeterminate"}
            onCheckedChange={(e) => sync.pickAll(e.checked === true)}
            minW="0"
            data-testid="swx-settlement-sync-all"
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
            loading={sync.busy && sync.asking?.from === null}
            onClick={() => sync.ask(chosen, null)}
            data-testid="swx-settlement-sync"
          >
            <Icon as={RefreshCw} boxSize="4" />
            {t("swx:panel.sync.buttonCount", { n: chosen.length })}
          </Button>
        </HStack>
      )}
      {sync.answer !== null && sync.answer.from === null && <SyncResult answer={sync.answer} titleOf={titleOf} />}
    </>
  );
}

/** A row's MARK — where it stands in our settlement for the picked shop; nothing for a syncable row, nor before the
 *  read answers. Its tone tells done (in San) from held (not mapped) from the rest. */
export function RowSyncMark({ id }: { id: string }) {
  const { t } = useTranslation();
  const sync = useWalletSyncValue();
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
      data-testid={`swx-settlement-row-${id}-sync-state`}
      data-state={mark}
    >
      {markText(mark, t)}
    </Badge>
  );
}

/** A mark's words — each key written out, so the extension's keys test sees it. */
function markText(mark: Exclude<SyncMark, "syncable">, t: TFunction): string {
  switch (mark) {
    case "synced":
      return t("swx:panel.sync.state.synced");
    case "before_file_line":
      return t("swx:panel.sync.state.beforeFileLine");
    case "not_mapped":
      return t("swx:panel.sync.state.notMapped");
    default:
      return t("swx:panel.sync.state.skipped");
  }
}

/** A syncable row's CHECKBOX — beside the row's own toggle, never inside it, so a tick never opens the detail. None on
 *  any other row. */
export function RowSyncCheck({ row, title }: { row: ShopeeSettlement; title: string }) {
  const { t } = useTranslation();
  const sync = useWalletSyncValue();

  if (sync === null || !sync.offered.some((offered) => offered.transactionId === row.transactionId)) {
    return null;
  }

  const id = row.transactionId;

  return (
    <Checkbox.Root
      checked={sync.picked.has(id)}
      onCheckedChange={(e) => sync.tick(id, e.checked === true)}
      flexShrink={0}
      mt="0.5"
      data-testid={`swx-settlement-row-${id}-check`}
    >
      <Checkbox.HiddenInput aria-label={t("swx:panel.sync.check", { title })} />
      <Checkbox.Control />
    </Checkbox.Root>
  );
}

/** A row's OWN Sinkronkan, at the foot of its detail — for a syncable row, that one transaction: the same confirm, the
 *  same sync, its answer said here. Held, with a hint, while no shop is picked or its page's state read failed
 *  (whether it is syncable is not known then — the hint says which); nothing on a row the panel cannot send or whose
 *  mark says it is not syncable, nor while its read is still on its way. */
export function DetailSync({ row, titleOf }: { row: ShopeeSettlement; titleOf: (row: ShopeeSettlement) => string }) {
  const { t } = useTranslation();
  const sync = useWalletSyncValue();

  if (sync === null || !canSendRow(row)) {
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
            loading={sync.busy && sync.asking?.from === id}
            onClick={() => sync.ask([row], id)}
            data-testid={`swx-settlement-sync-one-${id}`}
          >
            <Icon as={RefreshCw} boxSize="3.5" />
            {t("swx:panel.sync.button")}
          </Button>
          {held && (
            <Text fontSize="xs" color="fg.muted" data-testid={`swx-settlement-sync-one-${id}-hint`}>
              {sync.shopId === 0n ? t("swx:panel.sync.pickShopFirst") : t("swx:panel.sync.stateFailed")}
            </Text>
          )}
        </Stack>
      )}
      {answer !== null && <SyncResult answer={answer} titleOf={titleOf} />}
    </Stack>
  );
}

/**
 * SYNC ASKS FIRST — the shared ConfirmDialog in the main tone, as #274's Jadikan Dikirim: its title the act, a sentence
 * naming the SHOP and how many (one says "this transaction"), then a plain list of what goes — each transaction's title
 * and amount — and Batal / Sinkronkan (n).
 *
 *   Sinkronkan ke Penyelesaian
 *   2 transaksi akan dicatat di penyelesaian toko Melati Official.
 *   ┌ Penghasilan dari Pesanan #261201SWXW0001   +Rp 125.500 ┐
 *   │ Penarikan                                   −Rp 250.000 │
 *   └──────────────────────────────────────────────────────────┘
 *                                          [Batal] [Sinkronkan (2)]
 */
export function SyncConfirm({ titleOf, amountOf }: { titleOf: (row: ShopeeSettlement) => string; amountOf: (row: ShopeeSettlement) => string }) {
  const { t } = useTranslation();
  const sync = useWalletSyncValue();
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
      <Stack gap="field" data-testid="swx-settlement-sync-confirm" data-count={n} data-shop={sync.shopId.toString()}>
        <Text lineHeight="tall" data-testid="swx-settlement-sync-confirm-message">
          {n === 1
            ? t("swx:panel.sync.confirmOne", { shop: sync.shopName })
            : t("swx:panel.sync.confirmMany", { n, shop: sync.shopName })}
        </Text>

        <Box borderWidth="1px" borderRadius="l2" maxH="min(40dvh, 20rem)" layerStyle="scrollList" pe="0">
          {shown.rows.map((row) => (
            <HStack
              key={row.transactionId}
              justify="space-between"
              gap="3"
              px="3"
              py="2"
              borderBottomWidth="1px"
              _last={{ borderBottomWidth: "0" }}
              fontSize="sm"
              data-testid={`swx-settlement-sync-confirm-row-${row.transactionId}`}
            >
              <Text lineClamp={2} minW="0">
                {titleOf(row)}
              </Text>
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
 * THE ANSWER, IN PLACE — how many were recorded in our settlement now, how many were there already, then each one not
 * recorded with why (the panel's words for the outcome; the server's own beside them for another shop's order and a
 * failure, which say which shop and what went wrong); the rows a later call never sent; a failed call says so with the
 * app's words for the error.
 */
function SyncResult({ answer, titleOf }: { answer: SyncAnswer; titleOf: (row: ShopeeSettlement) => string }) {
  const { t } = useTranslation();

  if ("failed" in answer) {
    return (
      <Alert.Root status="error" data-testid="swx-settlement-sync-result" data-state="failed">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t("swx:panel.sync.failed")}</Alert.Title>
          <Alert.Description data-testid="swx-settlement-sync-failed">{answer.failed}</Alert.Description>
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
      data-testid="swx-settlement-sync-result"
      data-posted={posted.length}
      data-already={already.length}
      data-refused={refused.length}
    >
      <Alert.Indicator />
      <Alert.Content>
        {posted.length > 0 && <Alert.Title data-testid="swx-settlement-sync-posted">{t("swx:panel.sync.posted", { n: posted.length })}</Alert.Title>}
        {already.length > 0 && (
          <Text fontSize="sm" fontWeight="bold" data-testid="swx-settlement-sync-already">
            {t("swx:panel.sync.already", { n: already.length })}
          </Text>
        )}
        {refused.length > 0 && (
          <Stack gap="1" mt={done > 0 ? "1" : "0"}>
            <Text fontWeight="bold" fontSize="sm">
              {t("swx:panel.sync.refused", { n: refused.length })}
            </Text>
            {refused.map(({ row, why, message }) => (
              <Text key={row.transactionId} fontSize="sm" data-testid={`swx-settlement-sync-refused-${row.transactionId}`} data-why={why}>
                <Box as="span" fontWeight="bold">
                  {titleOf(row)}
                </Box>
                {" — "}
                {refusalText(why, message, t)}
              </Text>
            ))}
          </Stack>
        )}
        {answer.unsent.length > 0 && (
          <Text fontSize="sm" mt="1" data-testid="swx-settlement-sync-unsent">
            {t("swx:panel.sync.unsent", { n: answer.unsent.length, error: answer.unsentError })}
          </Text>
        )}
      </Alert.Content>
    </Alert.Root>
  );
}

/** Why one transaction was not recorded, in the panel's words — each key written out, so the keys test sees it; for
 *  another shop's order and a failure the server's own words follow (which shop, what went wrong); a reason the panel
 *  does not know says the server gave none it can read. */
function refusalText(why: SyncRefusal, message: string, t: TFunction): string {
  const withMessage = (words: string) => (message !== "" ? `${words} (${message})` : words);

  switch (why) {
    case "before_file_line":
      return t("swx:panel.sync.why.beforeFileLine");
    case "not_mapped":
      return t("swx:panel.sync.why.notMapped");
    case "skipped":
      return t("swx:panel.sync.why.skipped");
    case "other_shop":
      return withMessage(t("swx:panel.sync.why.otherShop"));
    case "failed":
      return withMessage(t("swx:panel.sync.why.failed"));
    default:
      return message !== "" ? message : t("swx:panel.sync.why.unknown");
  }
}
