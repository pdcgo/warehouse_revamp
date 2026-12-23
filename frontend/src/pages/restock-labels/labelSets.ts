import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { create } from "@bufbuild/protobuf";

import { restockClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import type { LabelSet, RunLabel, SourceId } from "../../features/labels/labelSet";
import { useRackCodes } from "../../features/racks/queries";
import { inboundLabelId, inboundOfLabel } from "../../features/restock/labelsPath";
import { inboundParcelQuery } from "../../features/restockResolution/queries";
import type { InboundParcel } from "../../features/restockResolution/resolutions";
import { goodOf, inboundPrintable, shortOf } from "../../features/restockResolution/resolutions";
import type { RestockLabel, RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import {
  RestockLabelSchema,
  RestockRequestByIdsDataType,
  RestockRequestStatus,
} from "../../gen/warehouse/inventory/v1/restock_request_pb";

// ONE RESTOCK'S LABELS — what Cetak Label holds for each restock on it (labels-print-several-restocks): Diterima, the
// server's, one per placement; Tiba, its own lines, one per product, as many as ordered, no placement and no batch
// (labels-print-from-arrived).
export interface RestockLabelSet extends LabelSet {
  restock: RestockRequest | null;
}

/** A supplier's reshipping on the same print — its labels are in the parcel, as a restock's are in the restock. */
export interface InboundLabelSet extends LabelSet {
  parcel: InboundParcel | null;
}

export const isPrintable = (status: RestockRequestStatus) =>
  status === RestockRequestStatus.ACCEPTED || status === RestockRequestStatus.ARRIVED;

/** An arrived restock's labels — its lines as they are, before anything is counted or placed. */
function arrivedLabels(restock: RestockRequest): RestockLabel[] {
  return restock.items.map((item) =>
    create(RestockLabelSchema, {
      productId: item.productId,
      productCode: item.productCode,
      name: item.name,
      quantity: item.count,
      placementCode: "",
      batchId: 0n,
    }),
  );
}

/** What one restock's part of the read carried — the restock, and an accepted one's labels. */
interface Answered {
  restock: RestockRequest | null;
  labels: RestockLabel[] | null;
  excludedCount: bigint;
}

/**
 * Every restock's labels, in the order given — read in ONE call (owner: *"restock detail harusnya ada yang dipanggil
 * ids"*, the-labels-mark-their-one-by-one-read): `RestockRequestByIds` with the restock and, for an accepted one, its
 * labels, where the page used to ask RestockRequestDetail and RestockRequestLabels for each restock (5 restocks were up to
 * 10 calls, 50 up to 100). A restock put on the print is a new set of ids, so the read runs again; the restocks already on
 * it keep their answer meanwhile (`listQuery` — the same print, refined) and the new one loads in its own row.
 */
function useRestockLabelSets(teamId: bigint | undefined, ids: bigint[]): RestockLabelSet[] {
  const query = useQuery({
    ...listQuery,
    queryKey: key.restock(teamId, { labelSets: ids.join(",") }),
    enabled: teamId !== undefined && ids.length > 0,
    queryFn: async () => {
      const res = await restockClient.restockRequestByIds({
        teamId: teamId!,
        filter: { ids },
        dataRequest: [RestockRequestByIdsDataType.RESTOCK_REQUEST, RestockRequestByIdsDataType.LABELS],
      });

      const answered = new Map<string, Answered>();
      for (const [id, list] of Object.entries(res.items)) {
        const one: Answered = { restock: null, labels: null, excludedCount: 0n };
        for (const item of list.items) {
          if (item.d.case === "restockRequest") one.restock = item.d.value;
          if (item.d.case === "labels") {
            one.labels = item.d.value.labels;
            one.excludedCount = item.d.value.excludedCount;
          }
        }
        answered.set(id, one);
      }

      return answered;
    },
  });

  return useMemo(
    () =>
      ids.map((id): RestockLabelSet => {
        const base = { id: id.toString(), restock: null, error: null, arrived: false, labels: [], excludedCount: 0n };
        const one = query.data?.get(id.toString());

        if (!one) {
          // Not in the answer: still on its way (the first read, or a restock just put on while the others' answer is
          // kept), the read failed, or the restock is not this warehouse's — absent, as the server never confirms it.
          if (query.isError) return { ...base, state: "error", error: query.error };
          if (query.isPending || query.isPlaceholderData) return { ...base, state: "loading" };
          return { ...base, state: "error" };
        }

        const restock = one.restock;
        if (!restock) return { ...base, state: "error" };
        if (!isPrintable(restock.status)) return { ...base, restock, state: "notPrintable" };
        if (restock.status === RestockRequestStatus.ARRIVED) {
          return { ...base, restock, state: "ready", arrived: true, labels: arrivedLabels(restock) };
        }
        // An accepted restock's labels travel with it in the same answer — none is a restock that could not be read whole.
        if (!one.labels) return { ...base, restock, state: "error" };

        return { ...base, restock, state: "ready", labels: one.labels, excludedCount: one.excludedCount };
      }),
    // The ids and the read's answer are the whole input; the query object itself is new on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join(","), query.data, query.status, query.isPlaceholderData, query.error],
  );
}

/** Tiba — its lines, as many as the supplier sent, no placement; Diterima — the good units, on the rack they went to. */
function inboundLabels(parcel: InboundParcel, rackCodes: Record<string, string>): RunLabel[] {
  return parcel.lines.flatMap((line) => {
    const label = { productId: line.productId, productCode: line.productCode, name: line.name, batchId: 0n };
    if (parcel.status === "ARRIVED") return [{ ...label, quantity: line.count, placementCode: "" }];
    const good = goodOf(line);

    // A rack the warehouse's list does not name reads as its number.
    return good > 0n ? [{ ...label, quantity: good, placementCode: rackCodes[line.rackId.toString()] ?? `#${line.rackId}` }] : [];
  });
}

/** Every reshipping's labels. ⚠ ONE CALL PER PARCEL (pending.ts): no read takes several of them yet. */
function useInboundLabelSets(teamId: bigint | undefined, ids: bigint[]): InboundLabelSet[] {
  const racks = useRackCodes({ warehouseId: teamId ?? 0n, enabled: teamId !== undefined && ids.length > 0 });
  const answers = useQueries({ queries: ids.map((id) => inboundParcelQuery(teamId, id)) });
  const answered = answers.map((a) => `${a.status}:${a.dataUpdatedAt}:${a.errorUpdatedAt}`).join("|");

  return useMemo(
    () =>
      ids.map((number, i): InboundLabelSet => {
        const answer = answers[i];
        const base = { id: inboundLabelId(number), parcel: null, error: null, arrived: false, labels: [], excludedCount: 0n };
        const parcel = answer?.data;

        if (!parcel) {
          if (answer?.isError) return { ...base, state: "error", error: answer.error };
          return { ...base, state: answer?.isPending ? "loading" : "error" };
        }
        if (!inboundPrintable(parcel.status)) return { ...base, parcel, state: "notPrintable" };
        if (parcel.status === "ARRIVED") return { ...base, parcel, state: "ready", arrived: true, labels: inboundLabels(parcel, {}) };
        // Counted in: its labels name their racks, so they wait for the warehouse's list.
        if (!racks.data) return { ...base, parcel, state: racks.isError ? "error" : "loading", error: racks.error };

        return {
          ...base,
          parcel,
          state: "ready",
          labels: inboundLabels(parcel, racks.data),
          excludedCount: parcel.lines.reduce((sum, line) => sum + (line.broken ?? 0n) + shortOf(line), 0n),
        };
      }),
    // The ids and what each read answered are the whole input; the query objects themselves are new on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join(","), answered, racks.data, racks.status],
  );
}

/** Everything on the print, in the order it was put there — restocks and reshippings alike. */
export function useLabelSets(teamId: bigint | undefined, ids: SourceId[]): (RestockLabelSet | InboundLabelSet)[] {
  const restocks = useRestockLabelSets(teamId, ids.filter((id) => inboundOfLabel(id) === null).map(BigInt));
  const parcels = useInboundLabelSets(teamId, ids.flatMap((id) => inboundOfLabel(id) ?? []));

  return useMemo(
    () => {
      const byId = new Map<SourceId, RestockLabelSet | InboundLabelSet>([...restocks, ...parcels].map((set) => [set.id, set]));

      return ids.flatMap((id) => byId.get(id) ?? []);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join(","), restocks, parcels],
  );
}
