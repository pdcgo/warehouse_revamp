import type { TFunction } from "i18next";

import { ExpenseKind, type ExpenseRecord } from "../../gen/warehouse/expense/v1/expense_pb";
import { expenseKindLabel } from "../../components/pickers/ExpenseKindSelect";
import { typeDef, typeLabel } from "../../features/expense/expenseTypes";
import type { XlsxSheet } from "../../lib/xlsxFile";

// BIAYA'S FILE — what Ekspor writes (the-expenses-list-takes-the-list-shape, the accept's README row 17;
// a-report-export-is-the-whole-view-as-a-file). The rows come from every page of ExpenseList (queries.ts'
// fetchEveryExpense); the names beside the ids from the accounts', shops' and people's own reads, for every row.

/** The names the file writes beside the ids — read once for the whole set of rows. */
export interface ExpenseFileNames {
  account: (row: ExpenseRecord) => string;
  shop: (row: ExpenseRecord) => string;
  recordedBy: (row: ExpenseRecord) => string;
}

/**
 * THE FILE: every row the filters select, every page, in the list's order; the table's columns with the group and the
 * type apart; the corrections as their own rows, saying which expense they correct; the amount a NUMBER, signed as the
 * totals count it — money in minus, a correction its own sign — so the column sums to the Total card.
 */
export function expenseFileSheet(rows: readonly ExpenseRecord[], names: ExpenseFileNames, t: TFunction): XlsxSheet {
  const columns = ["id", "date", "group", "type", "shop", "paidFrom", "note", "recordedBy", "amount", "corrects"].map(
    (key) => ({ heading: t(`expenses.shape.file.${key}`) }),
  );

  return {
    name: t("expenses.shape.file.sheet"),
    columns,
    rows: rows.map((row) => {
      const def = typeDef(row.type);
      const signed = def?.direction === "in" ? -row.amount : row.amount;

      return [
        Number(row.id),
        row.occurredAt,
        expenseKindLabel(t, row.kind),
        def ? typeLabel(t, def) : row.kind === ExpenseKind.STOCK_LOSS ? null : t("expenses.types.noType"),
        row.shopId === 0n ? null : names.shop(row),
        row.financeAccountId === 0n ? null : names.account(row),
        row.note || null,
        names.recordedBy(row),
        signed,
        row.adjustsExpenseId === 0n ? null : Number(row.adjustsExpenseId),
      ];
    }),
  };
}
