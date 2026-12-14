import type { TFunction } from "i18next";

import { type MetricDef, isTimeGroup } from "../../features/analytic/catalogue";
import type { WholeReport } from "../../features/analytic/export";
import type { XlsxCell, XlsxSheet } from "../../lib/xlsxFile";
import { keyLabel, metricHeadings } from "./format";

// THE REPORT'S SHEET (the-analytic-report-downloads-as-excel) — the table as it is on screen, every row of it:
//
//                     Pesanan dibuat                    ← each metric's name merged across its fields
//   Toko              Jumlah   Total          …         ← its fields in the screen's short words; the group merged down
//   Toko Melati       42       1250000.125    …         a row per key, in the screen's sort
//   #1044             0        0              …         a quiet key reads 0, as on screen
//
//   - the headings are the table's two rows (the-analytic-table-heads-each-metric-over-its-fields — metricHeadings):
//     the group's — or *Periode* for a time group — down both, each metric's name over its fields, the fields under it;
//   - the first column names the row as the table does (keyLabel: a shop's name, a day, the week it starts …);
//   - every figure is the NUMBER itself — exact, the screen rounds and the file does not; a ratio is the exact ratio
//     under a percent format; a figure the screen reads "—" (unset) is an empty cell, never 0;
//   - the columns are the fields the reader was answered (`defs` = answeredFields): a warehouse's file has no seller
//     money, as its screen has none.
// No total row: the screen's table ends with its last row (the headline is the cards above it), and the server-made
// exports add a Total only where the screen's table has one.

/** A figure as a cell — a finite number as it is; anything else (unset, NaN, ∞) an empty cell. */
function figure(value: number | undefined): XlsxCell {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function reportSheet(
  report: Pick<WholeReport, "groupBy" | "keys" | "cells">,
  defs: MetricDef[],
  t: TFunction,
  language: string,
  names: Map<string, string>,
): XlsxSheet {
  const { groupBy, keys, cells } = report;
  const headings = metricHeadings(t, defs);
  const columns = headings.flatMap(({ def, fields }) => fields.map(({ field, label }) => ({ def, field, label })));

  return {
    name: t("analytic.title"),
    columns: [
      { heading: isTimeGroup(groupBy) ? t("analytic.period") : t(`analytic.group.${groupBy}`) },
      ...columns.map(({ field, label }) => ({
        heading: label,
        format: field.kind === "ratio" ? ("percent" as const) : ("plain" as const),
      })),
    ],
    groups: [{ heading: null, span: 1 }, ...headings.map(({ label, span }) => ({ heading: label, span }))],
    rows: keys.map((key) => [
      keyLabel(groupBy, key, t, language, names),
      ...columns.map(({ def, field }) => figure(cells[def.metricId]?.[key]?.[field.name])),
    ]),
  };
}

/** A word of the app's as a piece of a file name — lower case, a dash for anything not a letter or a digit. */
function slug(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

/** The file's name — the report and its period: `analitik-toko-2026-11-12-2026-12-11.xlsx`. */
export function exportFilename(t: TFunction, report: Pick<WholeReport, "groupBy">, from: string, to: string): string {
  return `${slug(t("analytic.title"))}-${slug(t(`analytic.group.${report.groupBy}`))}-${from}-${to}.xlsx`;
}
