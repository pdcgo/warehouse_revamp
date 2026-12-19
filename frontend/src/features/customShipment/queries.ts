import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Code, ConnectError } from "@connectrpc/connect";

import { customShipmentClient, inventoryClient, rpcError, supplierChannelClient, supplierClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import { useInvalidateStock } from "../inventory/queries";
import { supplierByIdsRowData, suppliersFromByIds } from "../suppliers/adapt";
import type { CustomShipment, CustomShipmentKind, CustomShipmentPick, CustomShipmentStatus, ReshipOption } from "./customShipments";
import { customShipmentFromWire, reshipOptionFromWire, wireKind, wireStatus } from "./adapt";
import { CustomShipmentKind as WireKind } from "../../gen/warehouse/inventory/v1/custom_shipment_pb";
import type { InboundParcel } from "../restockResolution/resolutions";
import { inboundFromWire, isInbound } from "../restockResolution/resolutions";
import { withSupplierNames } from "../restockResolution/queries";
import { type ScanCodes, readScanCodes } from "../picking/scanCodes";
import { NO_TAGS as NO_TAG_IDS } from "./tags/customShipmentTags";

// THE CUSTOM SHIPMENTS' READS AND WRITES — inventory_service's CustomShipmentService (backlog #88), for the five accepted
// screens (the-custom-shipments-prototype-is-accepted). Every read is the current team's: the server answers the selling
// team its own parcels, the warehouse the ones it ships — with no seller money (a-warehouse-sees-no-seller-money) — and
// another team NotFound. Keyed under ONE prefix, `customShipments`, so a move refreshes the list, the detail and the
// reship choices together.

export interface CustomShipmentListArgs {
  teamId: bigint | undefined;
  status?: CustomShipmentStatus;
  kind?: CustomShipmentKind;
  /** The selling list's warehouse lens — 0 = every warehouse. */
  warehouseId: bigint;
  /**
   * Free text over the number, the recipient and a line's product — sent AS TYPED, however short: the server answers a
   * one- or two-letter term too (a-product-picker-needs-no-two-letters' spirit; rpc.md, the list's volume table).
   */
  q: string;
  /**
   * Backlog #101 — the Kind filter's third pick, the supplier's reshipping (kind SUPPLIER_RESHIPPING) — `kind` is then
   * ignored. The selling team's list answers both ways when no direction is asked (custom_shipment.proto
   * `CustomShipmentListFilter.direction`), so its inbound parcels come back among the outbound ones, as `inbound`.
   */
  inboundKind?: boolean;
  /**
   * Backlog #193 — the Tag filter: a parcel carrying ANY of these (custom-shipments-have-their-own-tag-list); none = any
   * tag or none. The server's `tag_ids`, inside the list's one scope, so the rows and the count narrow alike.
   */
  tagIds?: readonly bigint[];
  page: number;
  pageSize: number;
}

export function useCustomShipments(args: CustomShipmentListArgs) {
  const { teamId, status, kind, warehouseId, q, inboundKind = false, tagIds = NO_TAG_IDS, page, pageSize } = args;

  return useQuery({
    // EVERY filter is the server's (the list is paged), so every one is in the key.
    queryKey: key.customShipments(teamId, {
      list: true,
      status: status ?? "",
      kind: inboundKind ? "SUPPLIER_RESHIPPING" : (kind ?? ""),
      warehouseId: warehouseId.toString(),
      q,
      tagIds: tagIds.join(","),
      page,
      pageSize,
    }),
    ...listQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await customShipmentClient.customShipmentList({
        teamId: teamId!,
        filter: {
          status: wireStatus(status),
          kind: inboundKind ? WireKind.SUPPLIER_RESHIPPING : wireKind(kind),
          q,
          warehouseId,
          tagIds: [...tagIds],
        },
        page: { page, limit: pageSize },
      });
      // The page's inbound parcels (backlog #101) apart from the outbound ones — each drawn its own way — their
      // supplier names resolved in this same read.
      const inbound: InboundParcel[] = await withSupplierNames(teamId!, res.customShipments.filter(isInbound).map(inboundFromWire));

      return {
        shipments: res.customShipments.filter((m) => !isInbound(m)).map(customShipmentFromWire),
        inbound,
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

const notFound = (err: unknown) => err instanceof ConnectError && err.code === Code.NotFound;

/** One parcel as the current team may read it — `null` when the server says NotFound (another team's, another warehouse's). */
export function useCustomShipment(args: { teamId: bigint | undefined; id: bigint }) {
  const { teamId, id } = args;

  return useQuery({
    queryKey: key.customShipments(teamId, { id: id.toString() }),
    enabled: teamId !== undefined && id > 0n,
    queryFn: async (): Promise<CustomShipment | null> => {
      try {
        const res = await customShipmentClient.customShipmentDetail({ teamId: teamId!, id });

        return res.customShipment ? customShipmentFromWire(res.customShipment) : null;
      } catch (err) {
        if (notFound(err)) return null;
        throw err;
      }
    },
  });
}

// THE WAREHOUSE'S PICK PAGE — the parcel and the racks its sample's take drew, fetched TOGETHER as the order pick page's
// read (features/picking `usePickOrder`): the lines are useless without the shelves. The racks are the take's
// (StockPickLocations by the parcel's `transaction_id`, in this warehouse); a reship took nothing, so it asks none.
export function useCustomShipmentPick(args: { warehouseId: bigint | undefined; id: bigint }) {
  const { warehouseId, id } = args;

  return useQuery({
    queryKey: key.customShipments(warehouseId, { pick: id.toString() }),
    enabled: warehouseId !== undefined && id > 0n,
    queryFn: async (): Promise<{ shipment: CustomShipment | null; picks: CustomShipmentPick[]; codes: ScanCodes }> => {
      let shipment: CustomShipment | null = null;
      try {
        const res = await customShipmentClient.customShipmentDetail({ teamId: warehouseId!, id });
        shipment = res.customShipment ? customShipmentFromWire(res.customShipment) : null;
      } catch (err) {
        if (notFound(err)) return { shipment: null, picks: [], codes: new Map() };
        throw err;
      }

      const transactionId = shipment?.transactionId ?? 0n;
      // THE CODES ITS ITEM SCAN TAKES (backlog #152) — a requested parcel is the one being scanned: its products' codes now
      // and former codes, beside the racks, one read for the page (the order pick page's own, features/picking).
      const scanned = shipment?.status === "REQUESTED" ? shipment.items.map((item) => item.productId) : [];

      const [places, codes] = await Promise.all([
        shipment?.kind === "SAMPLE" && transactionId > 0n
          ? inventoryClient.stockPickLocations({ warehouseId: warehouseId!, transactionId })
          : Promise.resolve({ locations: [] }),
        scanned.length > 0 ? readScanCodes(warehouseId!, scanned) : Promise.resolve<ScanCodes>(new Map()),
      ]);

      return {
        shipment,
        picks: places.locations.map((loc) => ({
          productId: loc.productId,
          rackId: loc.rackId,
          rackCode: loc.rackCode,
          quantity: BigInt(loc.quantity),
        })),
        codes,
      };
    },
  });
}

// THE PICK LIST'S READ — any number of parcels in one walk (pages/custom-shipment-pick). ⚠ One CustomShipmentDetail and
// one StockPickLocations per parcel: no read takes several yet. Another warehouse's parcel, or none, is absent.
export function useCustomShipmentPicks(args: { warehouseId: bigint | undefined; ids: bigint[] }) {
  const { warehouseId, ids } = args;

  return useQuery({
    queryKey: key.customShipments(warehouseId, { picks: ids.join(",") }),
    enabled: warehouseId !== undefined && ids.length > 0,
    queryFn: async (): Promise<{ parcels: { shipment: CustomShipment; picks: CustomShipmentPick[] }[]; codes: ScanCodes }> => {
      const answers = await Promise.all(
        ids.map(async (id) => {
          let shipment: CustomShipment | null = null;
          try {
            const res = await customShipmentClient.customShipmentDetail({ teamId: warehouseId!, id });
            shipment = res.customShipment && !isInbound(res.customShipment) ? customShipmentFromWire(res.customShipment) : null;
          } catch (err) {
            if (notFound(err)) return undefined;
            throw err;
          }
          if (!shipment || shipment.warehouseId !== warehouseId) return undefined;

          const places =
            shipment.kind === "SAMPLE" && shipment.transactionId > 0n
              ? await inventoryClient.stockPickLocations({ warehouseId: warehouseId!, transactionId: shipment.transactionId })
              : { locations: [] };

          return {
            shipment,
            picks: places.locations.map((loc) => ({
              productId: loc.productId,
              rackId: loc.rackId,
              rackCode: loc.rackCode,
              quantity: BigInt(loc.quantity),
            })),
          };
        }),
      );
      const parcels = answers.flatMap((parcel) => (parcel ? [parcel] : []));
      const scanned = parcels.filter((p) => p.shipment.status === "REQUESTED").flatMap((p) => p.shipment.items.map((item) => item.productId));
      const codes: ScanCodes = scanned.length > 0 ? await readScanCodes(warehouseId!, scanned) : new Map();

      return { parcels, codes };
    },
  });
}

// WHAT A RESHIP CAN SEND — the team's received restocks with broken units still free, newest accept first. The accepted
// form picks one from a plain list, so it asks the largest page the server allows in one read (CLAUDE.md HARD RULE 9: a
// caller that needs the whole set asks for a large first page); `totalItems` tells the form when there are more.
//
// The server names each line's supplier and store by id; the recipient is PREFILLED from the supplier's record (the
// accepted design: name, contact, address — as far as the supplier's data goes), so the names are resolved in the SAME
// query function — SupplierByIds and SupplierChannelByIds, once each for the page — and a restock is never offered
// before the supplier it would prefill has arrived.
export const RESHIP_OPTIONS_PAGE = 200;

export function useReshipOptions(args: { teamId: bigint | undefined; enabled: boolean }) {
  const { teamId, enabled } = args;

  return useQuery({
    queryKey: key.customShipments(teamId, { reshipOptions: true }),
    enabled: enabled && teamId !== undefined,
    queryFn: async (): Promise<{ options: ReshipOption[]; totalItems: number }> => {
      const res = await customShipmentClient.customShipmentReshipOptions({
        teamId: teamId!,
        q: "",
        page: { page: 1, limit: RESHIP_OPTIONS_PAGE },
      });

      const options = res.options.map(reshipOptionFromWire);
      const lines = options.flatMap((o) => o.lines);
      const supplierIds = [...new Set(lines.map((l) => l.supplierId).filter((id) => id > 0n))];
      const channelIds = [...new Set(lines.map((l) => l.supplierChannelId).filter((id) => id > 0n))];

      const [suppliers, channels] = await Promise.all([
        supplierIds.length > 0
          ? supplierClient
              .supplierByIds({ teamId: teamId!, filter: { ids: supplierIds }, dataRequest: supplierByIdsRowData() })
              .then(suppliersFromByIds)
          : Promise.resolve(new Map<string, never>()),
        channelIds.length > 0
          ? supplierChannelClient.supplierChannelByIds({ teamId: teamId!, ids: channelIds }).then((r) => r.channels)
          : Promise.resolve({} as Record<string, { name: string }>),
      ]);

      for (const line of lines) {
        const supplier = line.supplierId > 0n ? suppliers.get(line.supplierId.toString()) : undefined;
        if (supplier) line.supplier = { id: supplier.id, name: supplier.name, contact: supplier.contact, address: supplier.address };
        line.storeName = line.supplierChannelId > 0n ? (channels[line.supplierChannelId.toString()]?.name ?? "") : "";
      }

      return { options, totalItems: Number(res.pageInfo?.totalItems ?? 0n) };
    },
  });
}

export function useInvalidateCustomShipments() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["customShipments"] });
}

// ── Writes ──────────────────────────────────────────────────────────────────────────────────────
//
// Two of them MOVE STOCK and refresh the stock screens too (useInvalidateStock): a sample's CREATE takes its units, and
// its CANCEL puts them back on the racks they left. The others change only the parcel. A refused write re-reads as well,
// so the screen behind it shows the parcel as it is now.

function useInvalidateShipmentsAndStock() {
  const invalidate = useInvalidateCustomShipments();
  const invalidateStock = useInvalidateStock();

  return async () => {
    await Promise.all([invalidate(), invalidateStock()]);
  };
}

export function useCreateCustomShipment() {
  const invalidate = useInvalidateShipmentsAndStock();
  const client = useQueryClient();

  return useMutation({
    mutationFn: async (vars: Parameters<typeof customShipmentClient.customShipmentCreate>[0]) => {
      const res = await customShipmentClient.customShipmentCreate(vars);

      return res.customShipment ? customShipmentFromWire(res.customShipment) : null;
    },
    onSuccess: async (_created, vars) => {
      await invalidate();
      // A RETURN (backlog #101 — `resolution` set) is also the restock's resolution row and its Riwayat row.
      if (vars.resolution) await client.invalidateQueries({ queryKey: ["restock"] });
    },
  });
}

export function useCancelCustomShipment() {
  const invalidate = useInvalidateShipmentsAndStock();

  return useMutation({
    mutationFn: (vars: Parameters<typeof customShipmentClient.customShipmentCancel>[0]) =>
      customShipmentClient.customShipmentCancel(vars),
    onSettled: () => invalidate(),
  });
}

export function useSetCustomShipmentCost() {
  const invalidate = useInvalidateCustomShipments();

  return useMutation({
    mutationFn: (vars: Parameters<typeof customShipmentClient.customShipmentCostSet>[0]) =>
      customShipmentClient.customShipmentCostSet(vars),
    onSettled: () => invalidate(),
  });
}

export function useMarkCustomShipmentPicked() {
  const invalidate = useInvalidateCustomShipments();

  return useMutation({
    mutationFn: (vars: Parameters<typeof customShipmentClient.customShipmentPicked>[0]) =>
      customShipmentClient.customShipmentPicked(vars),
    onSettled: () => invalidate(),
  });
}

// SEVERAL AT ONCE — ⚠ one CustomShipmentPicked per parcel, one after another; each has its own answer.
export function useMarkCustomShipmentsPicked() {
  const invalidate = useInvalidateCustomShipments();

  return useMutation({
    mutationFn: async (vars: { teamId: bigint; ids: bigint[] }) => {
      const results: { id: bigint; reason: string }[] = [];
      for (const id of vars.ids) {
        let reason = "";
        try {
          await customShipmentClient.customShipmentPicked({ teamId: vars.teamId, id });
        } catch (err) {
          reason = rpcError(err);
        }
        results.push({ id, reason });
      }

      return results;
    },
    onSettled: () => invalidate(),
  });
}

// *BARANG TIDAK KETEMU* (backlog #88 P6) — the shipping warehouse's goods-missing note. It writes one trail row and
// moves nothing (no status, no stock, nothing posts), so only the parcels are re-read — the list's badge, the page's
// notice and its trail — never the stock screens.
export function useReportGoodsMissing() {
  const invalidate = useInvalidateCustomShipments();

  return useMutation({
    mutationFn: async (vars: Parameters<typeof customShipmentClient.customShipmentMissingReport>[0]) => {
      const res = await customShipmentClient.customShipmentMissingReport(vars);

      return res.customShipment ? customShipmentFromWire(res.customShipment) : null;
    },
    onSettled: () => invalidate(),
  });
}

export function useHandOverCustomShipment() {
  const invalidate = useInvalidateCustomShipments();

  return useMutation({
    mutationFn: (vars: Parameters<typeof customShipmentClient.customShipmentHandover>[0]) =>
      customShipmentClient.customShipmentHandover(vars),
    onSettled: () => invalidate(),
  });
}
