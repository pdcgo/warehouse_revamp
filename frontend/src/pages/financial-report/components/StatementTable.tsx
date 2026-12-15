import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { Badge, Box, Flex, HStack, Icon, Link, Stack, Table, Text } from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";

import { IconHint } from "../../../components/feedback/IconHint";
import { useIsMobile } from "../../../layouts/shell";
import { formatRupiahBare } from "../../../lib/money";
import type { StatementRow, Totals } from "../statement";

// ONE STATEMENT, SAK EMKM's layout (the-financial-report-is-laba-rugi-and-neraca; accepted as drawn in #449): the
// section headings in caps, the lines indented under them, each subtotal and total bold with a rule above, and THE
// bottom line (Laba Bersih; Jumlah Kewajiban dan Ekuitas) on a grey ground between two rules. Two figure columns — the
// chosen period and the one before. The currency is said once, over the columns (the-rincian-says-rp-once, the account
// report's own table), so a figure reads `186.450.000`, a loss `−4.621.000` in red (formatRupiahBare's minus).
//
// A LINE OPENS ITS ROWS the way the account report's Rincian opens an account: the whole line is the link (its pointer,
// no hover tint — a-table-row-lights-up was reversed), its name a real link a keyboard reaches, whose hint names the
// page and the period it opens on.
//
// A phone reads each line as a block (a-phone-reads-each-line-as-a-block): the name left, the chosen period's figure
// right, the earlier period's small under it — two figure columns do not fit beside a name at 390.
//
// A NERACA THAT DOES NOT BALANCE (a-neraca-that-does-not-balance-shows-its-selisih): the Selisih line, last under
// Ekuitas on an amber ground with one line of why, whenever either column has a gap — absent when both sides meet.

/** Where a line's link goes, and what its hint says. */
export interface LineLink {
  href: string;
  hint: string;
}

export interface StatementTableProps {
  rows: StatementRow[];
  /** The chosen period's values — every row's, as the server read sent them. */
  current: Totals;
  /** The period before's — null when the team did not exist yet. */
  previous: Totals | null;
  currentLabel: string;
  previousLabel: string;
  /** A line's link, built for the chosen period by the page. */
  linkOf: (row: Extract<StatementRow, { kind: "line" }>) => LineLink | undefined;
  /** Footnote keys under `financialReport.footnotes`. */
  footnotes: string[];
  testId: string;
}

type Strength = "plain" | "total" | "bottom";

const strengthOf = (row: StatementRow): Strength =>
  row.kind === "result" && row.bottom ? "bottom" : row.kind === "subtotal" || row.kind === "result" ? "total" : "plain";

const INDENT: Record<number, string> = { 0: "0", 1: "6", 2: "12" };

export function StatementTable({
  rows,
  current,
  previous,
  currentLabel,
  previousLabel,
  linkOf,
  footnotes,
  testId,
}: StatementTableProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const gap = (current.selisih ?? 0) !== 0 || (previous?.selisih ?? 0) !== 0;
  const drawn = rows.filter((row) => row.kind !== "selisih" || gap);

  const labelOf = (row: StatementRow) => t(`financialReport.lines.${row.key}`);

  // A FIGURE — or *belum ada sumber*, or "—" where the team did not exist yet.
  const figure = (row: StatementRow, totals: Totals | null, column: "current" | "previous") => {
    const id = `statement-${row.key}-${column}`;
    if (totals === null) {
      return (
        <Text as="span" color="fg.subtle" data-testid={id}>
          —
        </Text>
      );
    }
    if (row.kind === "line" && row.noSource) {
      return (
        <IconHint hint={t("financialReport.noSource.hint")} testId={`statement-nosource-hint-${row.key}-${column}`}>
          <Badge colorPalette="gray" variant="subtle" tabIndex={0} cursor="help" data-testid={`${id}-nosource`}>
            {t("financialReport.noSource.badge")}
          </Badge>
        </IconHint>
      );
    }
    const value = totals[row.key] ?? 0;
    const strength = strengthOf(row);

    return (
      <Text
        as="span"
        whiteSpace="nowrap"
        fontWeight={strength === "plain" && row.kind !== "selisih" ? undefined : "bold"}
        color={
          row.kind === "selisih" ? "warning.fg" : value < 0 ? "fg.error" : column === "previous" && strength === "plain" ? "fg.muted" : undefined
        }
        data-testid={id}
      >
        {formatRupiahBare(value)}
      </Text>
    );
  };

  // A LINE'S NAME — its link where it has a page of rows; the Selisih's warning and its one line of why.
  const name = (row: StatementRow): ReactNode => {
    if (row.kind === "selisih") {
      return (
        <Stack gap="0.5">
          <HStack gap="1.5" color="warning.fg" fontWeight="bold">
            <Icon as={TriangleAlert} boxSize="4" />
            <Text as="span">{labelOf(row)}</Text>
          </HStack>
          <Text fontSize="xs" color="warning.fg" data-testid="statement-selisih-why">
            {t("financialReport.selisihWhy")}
          </Text>
        </Stack>
      );
    }
    const caps = row.kind === "heading" || (row.kind === "line" && row.caps);
    const text = (
      <Text
        as="span"
        fontWeight={caps || strengthOf(row) !== "plain" ? "bold" : undefined}
        textTransform={caps ? "uppercase" : undefined}
        letterSpacing={caps ? "wide" : undefined}
        fontSize={caps ? "xs" : undefined}
        color={row.kind === "heading" ? "fg.muted" : undefined}
      >
        {labelOf(row)}
      </Text>
    );
    const link = row.kind === "line" ? linkOf(row) : undefined;
    if (!link) return text;

    return (
      <IconHint hint={link.hint} testId={`statement-link-hint-${row.key}`}>
        <Link
          asChild
          color="inherit"
          textDecoration="none"
          _hover={{ textDecoration: "underline" }}
          _focusVisible={{ textDecoration: "underline" }}
        >
          <RouterLink to={link.href} onClick={(e) => e.stopPropagation()} data-testid={`statement-link-${row.key}`}>
            {text}
          </RouterLink>
        </Link>
      </IconHint>
    );
  };

  const indentOf = (row: StatementRow) => (row.kind === "line" ? INDENT[row.indent ?? 0] : "0");
  const opens = (row: StatementRow) => {
    const link = row.kind === "line" ? linkOf(row) : undefined;
    return link ? () => navigate(link.href) : undefined;
  };

  const notes = (
    <Stack gap="1" pt="1">
      {footnotes.map((key) => (
        <Text key={key} fontSize="xs" color="fg.muted" data-testid={`statement-footnote-${key}`}>
          {t(`financialReport.footnotes.${key}`)}
        </Text>
      ))}
    </Stack>
  );

  if (isMobile) {
    return (
      <Stack gap="0" data-testid={testId} data-layout="blocks">
        <Flex justify="space-between" align="end" gap="3" pb="2" borderBottomWidth="1px" borderColor="border">
          <Text fontSize="xs" color="fg.muted">
            {t("financialReport.columns.money")}
          </Text>
          <Stack gap="0" align="end" flexShrink="0">
            <Text fontSize="sm" fontWeight="bold" data-testid={`${testId}-col-current`}>
              {currentLabel}
            </Text>
            <Text fontSize="xs" color="fg.muted" data-testid={`${testId}-col-previous`}>
              {previousLabel}
            </Text>
          </Stack>
        </Flex>
        {drawn.map((row) => {
          const strength = strengthOf(row);
          if (row.kind === "heading") {
            return (
              <Box key={row.key} pt="4" pb="1" data-testid={`statement-row-${row.key}`}>
                {name(row)}
              </Box>
            );
          }

          return (
            <Flex
              key={row.key}
              justify="space-between"
              align="start"
              gap="3"
              py="2"
              ps={strength === "bottom" || row.kind === "selisih" ? "2" : indentOf(row)}
              pe={strength === "bottom" || row.kind === "selisih" ? "2" : undefined}
              bg={strength === "bottom" ? "bg.muted" : row.kind === "selisih" ? "warning.subtle" : undefined}
              borderTopWidth={strength === "plain" ? undefined : strength === "bottom" ? "2px" : "1px"}
              borderColor="fg.muted"
              cursor={opens(row) ? "pointer" : undefined}
              onClick={opens(row)}
              data-testid={`statement-row-${row.key}`}
            >
              <Box minW="0" fontSize="sm">
                {name(row)}
              </Box>
              <Stack gap="0" align="end" flexShrink="0" fontSize={strength === "bottom" ? "md" : "sm"}>
                {figure(row, current, "current")}
                <Box fontSize="xs">{figure(row, previous, "previous")}</Box>
              </Stack>
            </Flex>
          );
        })}
        {notes}
      </Stack>
    );
  }

  // The rule above a total — on its two figures only, as a statement draws it.
  const ruled = (strength: Strength) =>
    strength === "bottom"
      ? { borderTopWidth: "2px", borderTopColor: "fg", borderBottomWidth: "3px", borderBottomStyle: "double", borderBottomColor: "fg" }
      : strength === "total"
        ? { borderTopWidth: "1px", borderTopColor: "fg.muted" }
        : {};

  return (
    <Stack gap="1">
      <Text fontSize="xs" color="fg.muted" textAlign="end" data-testid={`${testId}-money-note`}>
        {t("financialReport.columns.money")}
      </Text>
      <Table.Root size="sm" data-testid={testId} data-layout="table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("financialReport.columns.line")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end" w="13rem" data-testid={`${testId}-col-current`}>
              {currentLabel}
            </Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end" w="13rem" data-testid={`${testId}-col-previous`}>
              {previousLabel}
            </Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {drawn.map((row) => {
            const strength = strengthOf(row);
            if (row.kind === "heading") {
              return (
                <Table.Row key={row.key} data-testid={`statement-row-${row.key}`}>
                  <Table.Cell colSpan={3} pt="5" pb="1" borderBottomWidth="0">
                    {name(row)}
                  </Table.Cell>
                </Table.Row>
              );
            }
            const ground = strength === "bottom" ? "bg.muted" : row.kind === "selisih" ? "warning.subtle" : undefined;
            const capsLine = row.kind === "line" && row.caps;

            return (
              <Table.Row
                key={row.key}
                bg={ground}
                cursor={opens(row) ? "pointer" : undefined}
                onClick={opens(row)}
                data-testid={`statement-row-${row.key}`}
              >
                <Table.Cell ps={indentOf(row)} pt={capsLine ? "5" : undefined} borderBottomWidth="0" fontSize={strength === "bottom" ? "md" : undefined}>
                  {name(row)}
                </Table.Cell>
                <Table.Cell
                  textAlign="end"
                  pt={capsLine ? "5" : undefined}
                  borderBottomWidth="0"
                  fontSize={strength === "bottom" ? "md" : undefined}
                  {...ruled(strength)}
                >
                  {figure(row, current, "current")}
                </Table.Cell>
                <Table.Cell
                  textAlign="end"
                  pt={capsLine ? "5" : undefined}
                  borderBottomWidth="0"
                  fontSize={strength === "bottom" ? "md" : undefined}
                  {...ruled(strength)}
                >
                  {figure(row, previous, "previous")}
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table.Root>
      {notes}
    </Stack>
  );
}
