import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orderDraftClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import { draftsFromList, orderDraftListRowData } from "./adapt";
import { CommonSortType } from "../../gen/warehouse/common/v1/list_pb";
import { OrderDraftRowSort } from "../../gen/warehouse/selling/v1/order_draft_pb";

// The draft screens' reads and writes (#195/#196).
//
// A draft is PERSONAL as well as team-scoped: the server narrows every one of these to the caller,
// so there is nothing for the client to filter and nothing it could ask for that would widen it.

// The list's filters (the-drafts-list-searches-and-filters-by-shop): the search box's term — already trimmed and debounced
// by the page — and the picked shop, 0n for every shop. Both reach the SERVER: the list is paginated, so narrowing the
// loaded page alone would leave the pager and the summary counting the whole set.
export interface OrderDraftFilters {
  search?: string;
  shopId?: bigint;
}

export function useOrderDrafts(args: {
  teamId: bigint | undefined;
  page: number;
  pageSize: number;
  source?: string;
} & OrderDraftFilters) {
  const { teamId, page, pageSize, source = "", search = "", shopId = 0n } = args;

  // `listQuery`: a page turn or a new filter refines the same question, so the previous rows stay on screen under the
  // caller's RefreshOverlay instead of the table tearing down (CLAUDE.md, rule 10).
  return useQuery({
    ...listQuery,
    // The filters are in the key, so each search answers from its own entry — a bigint is no JSON, hence the string.
    queryKey: key.orderDrafts(teamId, { page, pageSize, source, search, shopId: shopId.toString() }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await orderDraftClient.orderDraftList({
        teamId: teamId!,
        filter: { source, search, shopId },
        dataRequest: orderDraftListRowData(),
        page: { page, limit: pageSize },
      });

      return {
        drafts: draftsFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
        // The WHOLE filtered set's ready drafts, counted by the server (#16) — never this page's.
        readyCount: Number(res.readyCount),
        // Whether THIS answer was narrowed. The empty state picks its hint off the answer it stands in for, not off the
        // box: the box runs a debounce ahead of the answer, and a cleared search would flash "no drafts" over a list
        // that still holds the last search's empty result.
        filtered: search !== "" || shopId > 0n,
      };
    },
  });
}

// THE OLDEST DRAFT — one row, sorted by id ascending. Ids are issued in order, so the first one is the
// draft that has waited longest. It is a real figure off the existing list RPC, which is why the draft
// screen's "oldest" card needs no aggregate the server does not have.
//
// Keyed under `orderDrafts`, so a delete that invalidates the list refreshes this with it.
//
// It reads the oldest of the FILTERED set (the-drafts-list-searches-and-filters-by-shop): the summary cards follow the
// search and the shop as the order list's cards follow its filters, so the Tertua card answers the same question as
// the Draft and Siap cards beside it. The filters ride in the key too.
export function useOldestOrderDraft(teamId: bigint | undefined, filters: OrderDraftFilters = {}) {
  const { search = "", shopId = 0n } = filters;

  // `listQuery` as the list has it: a new search refines the same question, so the card keeps the last answer under the
  // refresh instead of blanking to "—" for a beat (CLAUDE.md, rule 10).
  return useQuery({
    ...listQuery,
    queryKey: key.orderDrafts(teamId, { oldest: "1", search, shopId: shopId.toString() }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await orderDraftClient.orderDraftList({
        teamId: teamId!,
        filter: { search, shopId },
        sort: {
          sortType: CommonSortType.ASC,
          s: { case: "orderDraft", value: OrderDraftRowSort.ID },
        },
        dataRequest: orderDraftListRowData(),
        page: { page: 1, limit: 1 },
      });

      return draftsFromList(res.items, res.ids)[0] ?? null;
    },
  });
}

export function useOrderDraft(args: { teamId: bigint | undefined; draftId: bigint }) {
  const { teamId, draftId } = args;

  return useQuery({
    queryKey: key.orderDrafts(teamId, { draftId: draftId.toString() }),
    enabled: teamId !== undefined && draftId > 0n,
    queryFn: async () => {
      const res = await orderDraftClient.orderDraftDetail({ teamId: teamId!, draftId });

      return res.draft ?? null;
    },
  });
}

export function useInvalidateOrderDrafts() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["orderDrafts"] });
}

// ── Writes ──────────────────────────────────────────────────────────────────────────────────────

export function useUpdateOrderDraft() {
  const invalidate = useInvalidateOrderDrafts();

  return useMutation({
    mutationFn: (vars: Parameters<typeof orderDraftClient.orderDraftUpdate>[0]) =>
      orderDraftClient.orderDraftUpdate(vars),
    onSuccess: () => invalidate(),
  });
}

// ⚠ NO PUSH FROM THE APP. Only the third-party app drafts (drafts-exist-only-for-the-third-party-app); the order form's
// Save as Draft is gone with OrderDraftPromote (a-draft-becomes-an-order-through-order-create).

// Bulk by design (#195): pruning is entirely manual — nothing expires — so the screen must be able
// to clear a selection in one action rather than one row at a time.
export function useDeleteOrderDrafts() {
  const invalidate = useInvalidateOrderDrafts();

  return useMutation({
    mutationFn: (vars: Parameters<typeof orderDraftClient.orderDraftDelete>[0]) =>
      orderDraftClient.orderDraftDelete(vars),
    onSuccess: () => invalidate(),
  });
}

