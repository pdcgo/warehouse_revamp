import { useTranslation } from "react-i18next";
import { Box, Flex, Stack, Table, Text } from "@chakra-ui/react";

import { SortableHeader, type SortState } from "../../../components/chrome/SortableHeader";
import { type MetricDef, type TableGroup, isTimeGroup, metricSlug } from "../../../features/analytic/catalogue";
import type { MetricBody, ReportKey, ReportSort } from "../../../features/analytic/provider";
import { useIsMobile } from "../../../layouts/shell";
import { formatFigure, metricHeadings } from "../format";

/** A column's sort id — `key` for the period, `<metricId>|<field>` for a figure. */
function columnOf(sort: ReportSort | null): SortState<string> | null {
  if (!sort) return null;

  return sort.by === "key" ? { by: "key", dir: sort.dir } : { by: `${sort.metricId}|${sort.field}`, dir: sort.dir };
}

function sortOf(next: SortState<string>): ReportSort {
  if (next.by === "key") return { by: "key", dir: next.dir };

  const [metricId = "", field = ""] = next.by.split("|");

  return { by: "field", metricId, field, dir: next.dir };
}

const NBSP = "\u00a0";

/**
 * A HEADING IN AT MOST TWO LINES (one-context-per-column-and-never-three-lines: *"1 line lebih dari 2 baris"*). A wide
 * table's column is only as wide as its figures, so a heading of several words wrapped one word a line — *Konten /
 * · / endorse*, *Units / back / on the / shelf*. Two rules, written into the heading's spaces:
 *   - the middle dot of an expense type's words (Biaya's, shared — expenses.types.type.*) stays with the word before
 *     it: a no-break space before it, so *Konten ·* / *endorse*, never a dot alone or opening a line;
 *   - a heading of three words or more may break at ONE space only — the one leaving the longer line shortest — and the
 *     others hold. Its longer half is then one unbreakable run, which the column cannot get narrower than: the
 *     column widens to it instead of the words going to a third line, and nothing is cut.
 * Only the table's headings — the headline cards, graphs and sort lists read the same label as it is.
 */
function inTwoLines(label: string): string {
  const words = label.replace(/ ·/g, `${NBSP}·`).split(" ");
  if (words.length < 3) return words.join(" ");

  let at = 1;
  let longest = Infinity;
  for (let i = 1; i < words.length; i++) {
    const longer = Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length);
    if (longer < longest) {
      longest = longer;
      at = i;
    }
  }

  return `${words.slice(0, at).join(NBSP)} ${words.slice(at).join(NBSP)}`;
}

// THE TABLE — one row per key step 1 sent, a column per figure of every selected metric, whichever service it comes
// from. Sorted from its headings, largest first, then flipped (a-table-sorts-from-its-headings), one column at a time
// (one-sort-field-per-table). On a phone each row is a block, its figures as lines under its name
// (a-phone-reads-each-line-as-a-block).
//
// HEADED IN TWO ROWS (the-analytic-table-heads-each-metric-over-its-fields; owner: *"table header first metric name
// and the field"*) — metricHeadings:
//
//   ┃          ┃ Orders created           ┃ Ads expense ┃   each metric once, across its fields
//   ┃  Period  ┃ Count · Total · MP total ┃   Amount    ┃   its fields under it, the metric's words dropped
//
//   - the group's own column (Period, Shop, …) spans both rows;
//   - the sort stays on the field headings — the same sort ids and test ids (`analytic-sort-<field>`);
//   - a thin rule opens each metric's columns, so where one metric ends and the next begins reads down the table;
//   - on a phone, a row's figures sit under each metric's name, a small muted subheading, in the same short words.
export function ReportTable({
  groupBy,
  keys,
  defs,
  cells,
  sort,
  onSortChange,
  labelOf,
}: {
  groupBy: TableGroup;
  keys: ReportKey[];
  defs: MetricDef[];
  cells: Record<string, Record<ReportKey, MetricBody>>;
  sort: ReportSort | null;
  onSortChange: (next: ReportSort) => void;
  labelOf: (key: ReportKey) => string;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const headings = metricHeadings(t, defs);
  // Every figure's column, left to right; `opens` marks a metric's first, where its rule is drawn.
  const columns = headings.flatMap(({ def, fields }) => fields.map((f, at) => ({ def, ...f, opens: at === 0 })));
  // A field the service left unset stays undefined, and reads "—" (formatFigure).
  const value = (key: ReportKey, metricId: string, field: string) => cells[metricId]?.[key]?.[field];

  if (keys.length === 0) {
    return (
      <Text fontSize="sm" color="fg.muted" data-testid="analytic-table-empty">
        {t("analytic.empty.noRows")}
      </Text>
    );
  }

  if (isMobile) {
    return (
      <Stack gap="0" data-testid="analytic-table">
        {keys.map((key) => (
          <Stack key={key} gap="1" py="3" borderBottomWidth="1px" borderColor="border" data-testid={`analytic-row-${key}`}>
            <Text fontSize="sm" fontWeight="bold">
              {labelOf(key)}
            </Text>
            {headings.map(({ def, label, fields }) => (
              <Stack key={def.metricId} gap="1">
                {/* The metric's name over its figures — a small muted subheading, as the table's top heading row.
                    Its test id is the block's own (not `analytic-row-…`, which names the rows). */}
                <Text
                  fontSize="xs"
                  fontWeight="semibold"
                  color="fg.muted"
                  pt="1"
                  data-testid={`analytic-sub-metric-${metricSlug(def.metricId)}`}
                >
                  {label}
                </Text>
                {fields.map(({ field, id, label: fieldWords }) => (
                  <Flex key={id} justify="space-between" gap="3" fontSize="sm">
                    <Text color="fg.muted">{fieldWords}</Text>
                    <Text whiteSpace="nowrap" data-testid={`analytic-cell-${key}-${field.name}`}>
                      {formatFigure(field.kind, value(key, def.metricId, field.name))}
                    </Text>
                  </Flex>
                ))}
              </Stack>
            ))}
          </Stack>
        ))}
      </Stack>
    );
  }

  const current = columnOf(sort);
  const change = (next: SortState<string>) => onSortChange(sortOf(next));
  // A WIDE TABLE FITS THE SCREEN: a heading and a row's name may take two lines, never three (inTwoLines), so a
  // table of many columns — Account changes by account, thirteen of them — is as wide as its figures, not its longest
  // words (the-finance-prototype-is-accepted: it ran ~40 px past a 1440 screen). The figures never wrap.
  const wraps = { whiteSpace: "normal", verticalAlign: "bottom" } as const;
  // PAST TWELVE FIGURES the cells' side padding tightens (8 px → 6 px a side), so the table still fits: Account changes
  // gained its tenth change type, *Money in* (money-in-on-biaya-is-its-own-change-type) — fourteen columns, ~25 px past a
  // 1440 screen at the default padding. A table of twelve or fewer figures is unchanged.
  const pad = columns.length > 12 ? ({ px: "1.5" } as const) : {};
  // THE THIN RULE that opens each metric's columns, from its heading down through every row.
  const rule = (opens: boolean) => (opens ? ({ borderInlineStartWidth: "1px", borderInlineStartColor: "border" } as const) : {});

  // BANDED — every second row on the palest rose (`striped`, theme.ts's one switch): the Analytic page is the only one
  // whose tables opt in (a-statistic-table-is-banded-and-its-headings-bold, owner: *"for now use just in page
  // analytic"*). A phone's block per row above is not a table row and is not banded.
  // The scroll box is a size container, so a metric's name can be centred on the part of its columns in view (`cqw`).
  return (
    <Table.ScrollArea containerType="inline-size">
      <Table.Root size="sm" striped data-testid="analytic-table">
        <Table.Header>
          <Table.Row>
            {/* The group's own column spans both heading rows. */}
            {isTimeGroup(groupBy) ? (
              <SortableHeader
                column="key"
                label={inTwoLines(t("analytic.period"))}
                sort={current}
                onSortChange={change}
                testId="analytic-sort-key"
                headerProps={{ rowSpan: 2, verticalAlign: "bottom" }}
              />
            ) : (
              <Table.ColumnHeader rowSpan={2} {...wraps} {...pad}>
                {inTwoLines(t(`analytic.group.${groupBy}`))}
              </Table.ColumnHeader>
            )}
            {/* Each metric once, across its fields — its name CENTRED over them (owner, 2026-12-14: "its centered, not
                align to left"). */}
            {headings.map(({ def, label, span }) => (
              <Table.ColumnHeader
                key={def.metricId}
                colSpan={span}
                {...wraps}
                {...pad}
                {...rule(true)}
                data-testid={`analytic-head-metric-${metricSlug(def.metricId)}`}
              >
                {/* A WIDE METRIC'S NAME STAYS IN VIEW: Expenses' 33 figures run past a 1440 screen, and a name centred
                    across ALL of them sat off-screen, the first row reading empty. So the name is centred on the part
                    of its columns in view: a block no wider than the scroll box (100cqw), held at the box's edge while
                    the columns scroll past (sticky inside its own heading). A metric that fits is simply centred. */}
                <Box display="block" position="sticky" left="0" maxW="100cqw" textAlign="center">
                  <Box as="span" display="inline-block" data-metric-name="">
                    {inTwoLines(label)}
                  </Box>
                </Box>
              </Table.ColumnHeader>
            ))}
          </Table.Row>
          <Table.Row>
            {/* Its fields under it — where the sort is. */}
            {columns.map(({ field, id, label, opens }) =>
              field.canSort ? (
                <SortableHeader
                  key={id}
                  column={id}
                  label={inTwoLines(label)}
                  sort={current}
                  onSortChange={change}
                  end
                  testId={`analytic-sort-${field.name}`}
                  headerProps={{ ...wraps, ...pad, ...rule(opens) }}
                />
              ) : (
                <Table.ColumnHeader key={id} textAlign="end" {...wraps} {...pad} {...rule(opens)}>
                  {inTwoLines(label)}
                </Table.ColumnHeader>
              ),
            )}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {keys.map((key) => (
            <Table.Row key={key} data-testid={`analytic-row-${key}`}>
              <Table.Cell whiteSpace={isTimeGroup(groupBy) ? "nowrap" : "normal"} minW="7rem" {...pad}>
                <Text lineClamp={2}>{labelOf(key)}</Text>
              </Table.Cell>
              {columns.map(({ def, field, id, opens }) => (
                <Table.Cell
                  key={id}
                  textAlign="end"
                  whiteSpace="nowrap"
                  {...pad}
                  {...rule(opens)}
                  data-testid={`analytic-cell-${key}-${field.name}`}
                >
                  {formatFigure(field.kind, value(key, def.metricId, field.name))}
                </Table.Cell>
              ))}
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Table.ScrollArea>
  );
}
