import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { expenseClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import {
  ExpenseListDataType,
  type ExpenseListResponseItem,
  type ExpenseKind,
  type ExpenseRecord,
  type ExpenseType,
  ExpenseRecordSchema,
  type ExpenseRowItem,
} from "../../gen/warehouse/expense/v1/expense_pb";

// The guideline list response carries per-id slices + a sorted `ids` list; the expenses screen wants
// ExpenseRecord[], so this rebuilds them from the EXPENSE (row) slice in id order, at the query
// boundary, leaving the screen unchanged.
function expensesFromList(items: ExpenseListResponseItem[], ids: bigint[]): ExpenseRecord[] {
  let rowMap: { [key: string]: ExpenseRowItem } = {};
  for (const it of items) {
    if (it.d.case === "expense") {
      rowMap = it.d.value.mapData;
    }
  }

  const out: ExpenseRecord[] = [];
  for (const id of ids) {
    const r = rowMap[id.toString()];
    if (r) {
      out.push(
        create(ExpenseRecordSchema, {
          id: r.id,
          teamId: r.teamId,
          shopId: r.shopId,
          kind: r.kind,
          amount: r.amount,
          occurredAt: r.occurredAt,
          note: r.note,
          createdBy: r.createdBy,
          createdAtUnix: r.createdAtUnix,
          adjustsExpenseId: r.adjustsExpenseId,
          netAmount: r.netAmount,
          financeAccountId: r.financeAccountId,
          isOverride: r.isOverride,
          // Group › Type on the row (expense-types-sit-under-groups); UNSPECIFIED on a row from before the types.
          type: r.type,
          // The door — ACCOUNT_PAGE for a Setor / Tarik Modal made on the account page (*Dicatat di halaman akun*).
          origin: r.origin,
        }),
      );
    }
  }

  return out;
}

// The expense screen's reads (#175). Query hooks live beside the screen that uses them, per the
// convention in api/queryClient.ts.

/** What the list asks for — the period, every filter of the bar, the page (the-expenses-list-takes-the-list-shape). */
export interface ExpenseListArgs {
  teamId: bigint | undefined;
  /** The period, inclusive, YYYY-MM-DD (Jakarta days); "" = open at that end. */
  from: string;
  to: string;
  kind: ExpenseKind;
  /** One type of the group, or UNSPECIFIED for the whole group (expense-types-sit-under-groups). */
  type: ExpenseType;
  /** One shop, or 0n — a selling team's only. */
  shopId: bigint;
  /** The account that paid (Dibayar dari), or 0n. */
  accountId: bigint;
  /** Words in the note, or "" — an expense and its corrections are found together (the server's rule). */
  search: string;
  page: number;
  pageSize: number;
}

/** The request ExpenseList is sent for `args` — the page's read and Ekspor's walk ask alike. */
function listRequest(args: ExpenseListArgs & { teamId: bigint }, page: number, pageSize: number, withTotals: boolean) {
  const { teamId, from, to, kind, type, shopId, accountId, search } = args;

  return {
    teamId,
    filter: { from, to, kind, type, shopId, financeAccountId: accountId, search },
    dataRequest: [ExpenseListDataType.EXPENSE],
    page: { page, limit: pageSize },
    // The card strip's figures — asked only when they are drawn (the-statistics-are-shut-and-read-when-opened).
    skipTotals: !withTotals,
  };
}

// A page of a team's expenses over the period and the filters — with the card strip's totals only when `withTotals`
// (a desktop always; a phone only while its 📊 is open). The flag is IN the key: opening the strip is this same read
// asked again with its totals, not a second one.
//
// `enabled` replaces the old `if (teamId === undefined) return` guard at the top of the loader: the
// team is not known on first paint (TeamProvider is still resolving memberships), and firing an
// unscoped request in that window would be rejected by the interceptor anyway.
export function useExpenses(args: ExpenseListArgs & { withTotals: boolean }) {
  const { teamId, from, to, kind, type, shopId, accountId, search, page, pageSize, withTotals } = args;

  return useQuery({
    // A filter, a page or the period REFINES the same list: the rows on screen stay while the next answer loads
    // (HARD RULE 10 — paired with RefreshOverlay on the page).
    ...listQuery,
    // The team is IN the key, and it is not optional — see api/queryClient.ts. Same filters, two
    // teams, two different answers.
    queryKey: key.expenses(teamId, {
      from,
      to,
      kind,
      type,
      shopId: shopId.toString(),
      accountId: accountId.toString(),
      search,
      page,
      pageSize,
      withTotals,
    }),
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await expenseClient.expenseList(listRequest({ ...args, teamId: teamId! }, page, pageSize, withTotals));

      return {
        expenses: expensesFromList(res.items, res.ids),
        // Absent when not asked for.
        totals: res.totals,
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

/** How many rows Ekspor reads per call while it walks the pages. */
export const EXPORT_PAGE_SIZE = 50;

/**
 * EVERY ROW THE FILTERS SELECT — Jenis too — for Ekspor (a-report-export-is-the-whole-view-as-a-file): the browser walks
 * ExpenseList page by page, no totals asked, until it holds `totalItems`. An action, not a query: nothing is cached.
 */
export async function fetchEveryExpense(args: Omit<ExpenseListArgs, "page" | "pageSize"> & { teamId: bigint }): Promise<ExpenseRecord[]> {
  const rows: ExpenseRecord[] = [];

  for (let page = 1; ; page++) {
    const res = await expenseClient.expenseList(
      listRequest({ ...args, page, pageSize: EXPORT_PAGE_SIZE }, page, EXPORT_PAGE_SIZE, false),
    );
    const got = expensesFromList(res.items, res.ids);
    rows.push(...got);
    if (got.length === 0 || rows.length >= Number(res.pageInfo?.totalItems ?? 0n)) break;
  }

  return rows;
}

// Every write on this screen invalidates the same way: the whole `expenses` domain, across every
// team and filter.
//
// Deliberately BROAD. An adjustment adds a row, changes its expense's net, the per-kind totals and the page counts —
// so "invalidate exactly the affected key" is a calculation that would be wrong the first time a filter is added. The
// domain has a handful of cached pages, not thousands, so refetching them costs nothing worth optimising for.
export function useInvalidateExpenses() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["expenses"] });
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// A mutation DECLARES WHAT IT INVALIDATES, here, beside the query it makes stale.
//
// That is the point of the conversion, not the `useMutation` call itself. Before it, a dialog took an
// `onDone` callback and the PAGE remembered to refetch — so "does the screen update after a write?"
// was answered by whoever wired the props, differently each time, and the same dialog opened from a
// second place quietly refreshed nothing. A write cannot forget to invalidate if invalidating is part
// of what the write IS.
//
// The split is deliberate: the hook owns the CACHE (what a write makes stale), the component owns the
// UX (the toast, closing the dialog, showing the error). Neither has to know the other's job, which
// is why the dialog no longer needs a handle on its parent's fetching.
//
// `onSuccess` RETURNS the invalidation promise on purpose — TanStack then awaits it, so the mutation
// is not "settled" until the list behind the dialog has actually refetched. Dropping the `return`
// makes the dialog close a beat before the row appears, which reads as a write that did not land.

interface SaveExpenseVars {
  teamId: bigint;
  /** The type's group — sent beside the type, which decides it (expense-types-sit-under-groups). */
  kind: ExpenseKind;
  /** Required — it decides the group, the direction and the account's change type. */
  type: ExpenseType;
  amount: number;
  occurredAt: string;
  shopId: bigint;
  note: string;
  /** The account that paid — required (an-expense-must-name-the-account-that-paid). */
  financeAccountId: bigint;
}

// Record a cost. Recording is the only write that makes an expense — it is never edited afterwards
// (an-expense-is-never-edited).
export function useSaveExpense() {
  const invalidate = useInvalidateExpenses();

  return useMutation({
    mutationFn: (vars: SaveExpenseVars) => expenseClient.expenseCreate(vars),
    onSuccess: () => invalidate(),
  });
}

interface AdjustExpenseVars {
  teamId: bigint;
  expenseId: bigint;
  /** The correction, SIGNED — not the new total. Never 0. */
  amount: number;
  note: string;
}

// A refusal that means THE SCREEN'S FIGURE IS STALE: the expense is gone (NotFound), or somebody corrected it first and
// this correction would now take it below 0 (FailedPrecondition). Either way the list behind the dialog read something
// the server no longer holds — and kept on screen, that stale net is the very figure that caused the refusal.
function staleRefusal(err: unknown): boolean {
  const code = ConnectError.from(err).code;

  return code === Code.FailedPrecondition || code === Code.NotFound;
}

// Correct a cost with a new row (every-correction-is-a-signed-adjustment) — Adjust, and Batalkan, which is an
// adjustment of minus what the expense still counts for.
//
// ⚠ SETTLED, NOT ONLY SUCCEEDED: a stale-figure refusal refetches too, so the person reads what the expense counts for
// NOW beside the refusal instead of retrying against the number that was refused. Any other failure (a validation, a
// role, the network) leaves the cache alone — nothing about the list changed.
export function useAdjustExpense() {
  const invalidate = useInvalidateExpenses();

  return useMutation({
    mutationFn: (vars: AdjustExpenseVars) => expenseClient.expenseAdjust(vars),
    onSettled: (_data, err) => (err === null || staleRefusal(err) ? invalidate() : undefined),
  });
}
