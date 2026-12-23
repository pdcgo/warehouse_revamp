import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Code, ConnectError } from "@connectrpc/connect";
import { rpcError, warehouseTransferClient } from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import { useInvalidateStock } from "../inventory/queries";
import { labelId } from "../picking/labelMatch";
import { type ScanCodes, readScanCodes } from "../picking/scanCodes";
import { fetchActors, useActors } from "../users/queries";
import { WarehouseTransferDirection, WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { transferListRowData, transfersFromList } from "./adapt";
import { toPick } from "./transferPick";

// The warehouse transfer screens' reads and writes (docs/business/inventory/warehouse_transfer.md).

export interface TransferListArgs {
  teamId: bigint | undefined;
  status: WarehouseTransferStatus;
  /** A warehouse's lens: leaving it, or coming to it. UNSPECIFIED on the selling side. */
  direction?: WarehouseTransferDirection;
  /** 0 = any. Selling side: either end. Warehouse side: the other end. */
  warehouseId?: bigint;
  /** 0 = every team. Warehouse side only — whose goods. */
  ownerTeamId?: bigint;
  /** Free text over number / tracking number / SKU / product name. */
  q?: string;
  /** Opened within these unix seconds; both 0 = any time. */
  fromUnix?: bigint;
  toUnix?: bigint;
  page: number;
  pageSize: number;
}

export function useWarehouseTransfers(args: TransferListArgs) {
  const { teamId, status, direction = 0, warehouseId = 0n, ownerTeamId = 0n, q = "", fromUnix = 0n, toUnix = 0n, page, pageSize } = args;

  return useQuery({
    // EVERY filter is server-side, so every one is in the key — each combination is a different question with its own
    // totalItems.
    queryKey: key.warehouseTransfer(teamId, {
      status,
      direction,
      warehouseId: warehouseId.toString(),
      ownerTeamId: ownerTeamId.toString(),
      q,
      fromUnix: fromUnix.toString(),
      toUnix: toUnix.toString(),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await warehouseTransferClient.warehouseTransferList({
        teamId: teamId!,
        filter: { status, direction, warehouseId, ownerTeamId, q, fromUnix, toUnix },
        dataRequest: transferListRowData(),
        page: { page, limit: pageSize },
      });

      const transfers = transfersFromList(res.items, res.ids);
      // Who opened, shipped, signed for and counted in each row, resolved once for the page rather than by each row.
      const actors = await fetchActors(
        transfers.flatMap((r) => [r.createdByUserId, r.shippedByUserId, r.arrivedByUserId, r.acceptedByUserId]),
      );

      return { transfers, actors, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

/**
 * HOW MANY transfers one step holds, for the cards over a warehouse's list — the list's own total for that step, so a card
 * and the tab under it never disagree.
 */
export function useWarehouseTransferCount(args: {
  teamId: bigint | undefined;
  status: WarehouseTransferStatus;
  direction: WarehouseTransferDirection;
  warehouseId: bigint;
  ownerTeamId: bigint;
}) {
  const { teamId, status, direction, warehouseId, ownerTeamId } = args;

  return useQuery({
    queryKey: key.warehouseTransfer(teamId, {
      count: true,
      status,
      direction,
      warehouseId: warehouseId.toString(),
      ownerTeamId: ownerTeamId.toString(),
    }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await warehouseTransferClient.warehouseTransferList({
        teamId: teamId!,
        filter: { status, direction, warehouseId, ownerTeamId },
        dataRequest: transferListRowData(),
        page: { page: 1, limit: 1 },
      });

      return Number(res.pageInfo?.totalItems ?? 0n);
    },
  });
}

export function useWarehouseTransfer(args: { teamId: bigint | undefined; transferId: bigint }) {
  const { teamId, transferId } = args;

  return useQuery({
    queryKey: key.warehouseTransfer(teamId, { transferId: transferId.toString() }),
    enabled: teamId !== undefined && transferId > 0n,
    queryFn: async () => {
      const res = await warehouseTransferClient.warehouseTransferDetail({ teamId: teamId!, transferId });

      return res.transfer ?? null;
    },
  });
}

/**
 * THE TRANSFERS' PICK LIST — the asked transfers this warehouse sends, in the asked order, and the codes their products
 * are scanned by. A transfer carries its own racks, so nothing else is read for the walk.
 *
 * ⚠ ONE CALL PER TRANSFER: no read takes several ids yet (pages/warehouse-transfer-pick/pending.ts). One that is not this
 * warehouse's reads NotFound and is left out, as the orders' read leaves out another building's.
 */
export function useTransferPicks(args: { warehouseId: bigint | undefined; ids: bigint[] }) {
  const { warehouseId, ids } = args;

  return useQuery({
    queryKey: key.warehouseTransfer(warehouseId, { picks: ids.join(",") }),
    enabled: warehouseId !== undefined && ids.length > 0,
    queryFn: async () => {
      const answers = await Promise.all(
        ids.map(async (transferId) => {
          try {
            return (await warehouseTransferClient.warehouseTransferDetail({ teamId: warehouseId!, transferId })).transfer;
          } catch (err) {
            if (ConnectError.from(err).code === Code.NotFound) return undefined;
            throw err;
          }
        }),
      );
      const transfers = answers.flatMap((transfer) =>
        transfer && transfer.fromWarehouseId === warehouseId ? [transfer] : [],
      );
      const scanned = transfers.filter((r) => toPick(r.status)).flatMap((r) => r.items.map((item) => item.productId));
      const codes: ScanCodes = scanned.length > 0 ? await readScanCodes(warehouseId!, scanned) : new Map();

      return { transfers, codes };
    },
  });
}

/** How many rows one scan reads — far more than a whole tracking number ever matches. */
const SCAN_LOOKUP_LIMIT = 100;
/** The list search's own cap: a longer code is no label's. */
const SCAN_CODE_MAX = 100;

/**
 * WHICH TRANSFERS A SCANNED LABEL IS, among this warehouse's own — leaving it or coming to it. The label's tracking number,
 * whole and whatever its case: every transfer that travelled under it. Else the transfer's number (*602*, *#602*), typed for
 * a box that has no label yet. The server's search is a substring one, so its rows are narrowed here.
 */
export async function lookupTransfers(warehouseId: bigint, raw: string): Promise<WarehouseTransfer[]> {
  const code = raw.trim().toLowerCase();
  if (code === "" || code.length > SCAN_CODE_MAX) return [];

  const res = await warehouseTransferClient.warehouseTransferList({
    teamId: warehouseId,
    filter: { q: code },
    dataRequest: transferListRowData(),
    page: { page: 1, limit: SCAN_LOOKUP_LIMIT },
  });
  const rows = transfersFromList(res.items, res.ids);

  const labelled = rows.filter((row) => row.receipt.trim().toLowerCase() === code);
  if (labelled.length > 0) return labelled;

  const id = labelId(code.replace(/^#/, ""));
  if (id === undefined) return [];
  const numbered = rows.find((row) => row.id === id);
  if (numbered) return [numbered];
  if (Number(res.pageInfo?.totalItems ?? 0n) <= SCAN_LOOKUP_LIMIT) return [];

  // A short number sits inside many tracking numbers, so its own row can be off the page: asked for by id.
  try {
    const detail = await warehouseTransferClient.warehouseTransferDetail({ teamId: warehouseId, transferId: id });
    return detail.transfer ? [detail.transfer] : [];
  } catch (err) {
    if (ConnectError.from(err).code === Code.NotFound) return [];
    throw err;
  }
}

/** What one typed line is — its transfers, none, or why it could not be asked. */
export interface TransferLookup {
  code: string;
  transfers: WarehouseTransfer[];
  error: string;
}

/** Every line typed at once. ⚠ ONE CALL PER LINE (no read takes several yet) — each with its own answer. */
export function useLookupTransfers() {
  return useMutation({
    mutationFn: (vars: { warehouseId: bigint; codes: string[] }) =>
      Promise.all(
        vars.codes.map(async (code): Promise<TransferLookup> => {
          try {
            return { code, transfers: await lookupTransfers(vars.warehouseId, code), error: "" };
          } catch (err) {
            return { code, transfers: [], error: rpcError(err) };
          }
        }),
      ),
  });
}

/**
 * THE SCANNED TRANSFERS AS THEY ARE NOW — each as its scan found it, then as its own read answers, so one that was shipped or
 * signed for moves to its next status by itself. ⚠ ONE CALL PER TRANSFER (no read takes several ids yet).
 *
 * `rereadOnReturn`: a pick list or an accept page was opened from here in a NEW TAB, so they are read again when the person
 * comes back — by name, as a-helper-link-opens-a-new-tab's pickers are; nothing re-reads on a tab switch before that.
 */
export function useScannedTransfers(args: { warehouseId: bigint; scanned: WarehouseTransfer[]; rereadOnReturn: boolean }) {
  const { warehouseId, scanned, rereadOnReturn } = args;

  return useQueries({
    queries: scanned.map((row) => ({
      queryKey: key.warehouseTransfer(warehouseId, { transferId: row.id.toString() }),
      refetchOnWindowFocus: rereadOnReturn ? ("always" as const) : false,
      queryFn: async () =>
        (await warehouseTransferClient.warehouseTransferDetail({ teamId: warehouseId, transferId: row.id })).transfer ?? null,
    })),
    combine: (answers) => scanned.map((row, i) => answers[i]?.data ?? row),
  });
}

/** How many of each printable status the picker offers before anything is typed. */
const LABELABLE_PAGE = 10;

/**
 * THE TRANSFERS THAT HAVE LABELS — the ones coming to this warehouse that are Tiba or Diterima, for Cetak Label's *Tambah
 * Transfer*, the newest first, narrowed by the list's own search. The list takes one status, so it is asked twice, as the
 * restocks' is (useLabelableRestocks). A picker feed: what is picked is read again, whole, by the page.
 */
export function useLabelableTransfers(args: { warehouseId: bigint | undefined; q: string }) {
  const { warehouseId, q } = args;

  return useQuery({
    queryKey: key.warehouseTransfer(warehouseId, { labelable: q }),
    ...referenceQuery,
    enabled: warehouseId !== undefined,
    queryFn: async () => {
      const ask = async (status: WarehouseTransferStatus) => {
        const res = await warehouseTransferClient.warehouseTransferList({
          teamId: warehouseId!,
          filter: { status, direction: WarehouseTransferDirection.INCOMING, q },
          dataRequest: transferListRowData(),
          page: { page: 1, limit: LABELABLE_PAGE },
        });

        return transfersFromList(res.items, res.ids);
      };
      const [arrived, accepted] = await Promise.all([ask(WarehouseTransferStatus.ARRIVED), ask(WarehouseTransferStatus.ACCEPTED)]);

      return [...arrived, ...accepted].sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
    },
  });
}

/** The people behind a transfer's trail, by id — the shared user lookup. */
export function useTransferActors(userIds: bigint[]) {
  return useActors(userIds);
}

export function useInvalidateTransfer() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["warehouseTransfer"] });
}

// ── Writes ──────────────────────────────────────────────────────────────────────────────────────
//
// Three of them MOVE STOCK, and those refresh the stock screens too (useInvalidateStock fans out to inventory, restock
// and racks): CREATE takes the units from A's book (a-transfer-takes-from-the-sender-at-create), CANCEL puts them back,
// and ACCEPT adds them to B's. The rest change only the transfer.

function useInvalidateTransferAndStock() {
  const invalidate = useInvalidateTransfer();
  const invalidateStock = useInvalidateStock();

  return async () => {
    await Promise.all([invalidate(), invalidateStock()]);
  };
}

export function useCreateWarehouseTransfer() {
  const invalidate = useInvalidateTransferAndStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferCreate>[0]) =>
      warehouseTransferClient.warehouseTransferCreate(vars),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateWarehouseTransfer() {
  const invalidate = useInvalidateTransfer();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferUpdate>[0]) =>
      warehouseTransferClient.warehouseTransferUpdate(vars),
    onSuccess: () => invalidate(),
  });
}

export function useCancelWarehouseTransfer() {
  const invalidate = useInvalidateTransferAndStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferCancel>[0]) =>
      warehouseTransferClient.warehouseTransferCancel(vars),
    onSuccess: () => invalidate(),
  });
}

export function useMarkLostWarehouseTransfer() {
  const invalidate = useInvalidateTransfer();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferMarkLost>[0]) =>
      warehouseTransferClient.warehouseTransferMarkLost(vars),
    onSuccess: () => invalidate(),
  });
}

export function useShipWarehouseTransfer() {
  const invalidate = useInvalidateTransfer();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferShip>[0]) =>
      warehouseTransferClient.warehouseTransferShip(vars),
    onSuccess: () => invalidate(),
  });
}

/** How one transfer of several went — `reason` is why it did not, "" when it did. */
export interface TransferStepResult {
  id: bigint;
  reason: string;
}

/** Where one transfer of several stands while the act runs. */
export type TransferStep = "running" | "done" | "failed";
export type OnTransferStep = (id: bigint, step: TransferStep, reason: string) => void;

// SEVERAL AT ONCE — ⚠ ONE CALL PER TRANSFER, one after another: no write takes several yet (the pages' pending.ts). Each
// has its own answer, so one refused holds up no other; the screens re-read once, after the last. `onStep` hears each one
// as its turn comes and as it is answered.
async function eachTransfer(
  ids: bigint[],
  act: (id: bigint) => Promise<unknown>,
  onStep?: OnTransferStep,
): Promise<TransferStepResult[]> {
  const results: TransferStepResult[] = [];
  for (const id of ids) {
    onStep?.(id, "running", "");
    let reason = "";
    try {
      await act(id);
    } catch (err) {
      reason = rpcError(err);
    }
    results.push({ id, reason });
    onStep?.(id, reason === "" ? "done" : "failed", reason);
  }

  return results;
}

export function useProcessWarehouseTransfers() {
  const invalidate = useInvalidateTransfer();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; transferIds: bigint[] }) =>
      eachTransfer(vars.transferIds, (transferId) =>
        warehouseTransferClient.warehouseTransferProcess({ teamId: vars.teamId, transferId }),
      ),
    onSettled: () => invalidate(),
  });
}

export function useShipWarehouseTransfers() {
  const invalidate = useInvalidateTransfer();

  return useMutation({
    mutationFn: (vars: {
      teamId: bigint;
      shipmentId: bigint;
      boxes: { transferId: bigint; receipt: string }[];
      onStep?: OnTransferStep;
    }) =>
      eachTransfer(
        vars.boxes.map((box) => box.transferId),
        (transferId) =>
          warehouseTransferClient.warehouseTransferShip({
            teamId: vars.teamId,
            transferId,
            shipmentId: vars.shipmentId,
            receipt: vars.boxes.find((box) => box.transferId === transferId)!.receipt,
          }),
        vars.onStep,
      ),
    onSettled: () => invalidate(),
  });
}

export function useArriveWarehouseTransfer() {
  const invalidate = useInvalidateTransfer();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferArrive>[0]) =>
      warehouseTransferClient.warehouseTransferArrive(vars),
    onSuccess: () => invalidate(),
  });
}

export function useArriveWarehouseTransfers() {
  const invalidate = useInvalidateTransfer();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; transferIds: bigint[]; onStep?: OnTransferStep }) =>
      eachTransfer(
        vars.transferIds,
        (transferId) => warehouseTransferClient.warehouseTransferArrive({ teamId: vars.teamId, transferId }),
        vars.onStep,
      ),
    onSettled: () => invalidate(),
  });
}

export function useAcceptWarehouseTransfer() {
  const invalidate = useInvalidateTransferAndStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferAccept>[0]) =>
      warehouseTransferClient.warehouseTransferAccept(vars),
    onSuccess: () => invalidate(),
  });
}

// KOREKSI JUMLAH TERIMA — warehouse B corrects an accepted transfer's arrived count
// (the-warehouse-corrects-a-wrong-stock-in-alone): units leave or enter B's batches and a rack, so it fans out as the
// accept does. A refused one re-reads too, so the page behind a stale form shows the line as it is now.
export function useCorrectTransferReceivedCount() {
  const invalidate = useInvalidateTransferAndStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof warehouseTransferClient.warehouseTransferReceivedCountCorrect>[0]) =>
      warehouseTransferClient.warehouseTransferReceivedCountCorrect(vars),
    onSettled: () => invalidate(),
  });
}
