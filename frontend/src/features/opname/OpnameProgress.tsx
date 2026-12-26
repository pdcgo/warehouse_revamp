import { Flex, Progress, Span, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

/** How many of a count's rows are counted, 0–100. A rack an `all` count lists empty has no row: 0. */
export function countedPercent(counted: bigint, rows: bigint): number {
  return rows > 0n ? Number((counted * 100n) / rows) : 0;
}

/**
 * HOW FAR A COUNT HAS GOT — its rows counted over its rows, and a thin bar under them, green once every row is in. The same
 * on the list, on the active count's card and on a rack's tile. `inline` puts the bar between the two on one line — under a
 * page's title.
 */
export function OpnameProgress({
  counted,
  rows,
  percent = false,
  inline = false,
  words,
  testId,
}: {
  counted: bigint;
  rows: bigint;
  /** The share, at the line's right — where the bar is wide. */
  percent?: boolean;
  /** One line: the words, the bar, the share. */
  inline?: boolean;
  /** In place of *3 / 6 baris* — quiet for a rack with nothing to count. */
  words?: string;
  testId?: string;
}) {
  const { t } = useTranslation();
  const share = countedPercent(counted, rows);
  const done = rows > 0n && counted === rows;

  const said = (
    <Span whiteSpace="nowrap" color={rows === 0n ? "fg.muted" : undefined} data-testid={testId}>
      {words ?? t("opnameSession.table.progressValue", { counted: counted.toString(), rows: rows.toString() })}
    </Span>
  );
  const shared = percent && (
    <Span fontSize="sm" fontWeight="bold" color={done ? "success.fg" : "fg"}>
      {share}%
    </Span>
  );
  const bar = (
    <Progress.Root size="xs" shape="full" colorPalette={done ? "success" : "brand"} value={share} flex={inline ? "1" : undefined}>
      <Progress.Track>
        <Progress.Range />
      </Progress.Track>
    </Progress.Root>
  );

  if (inline) {
    return (
      <Flex align="center" gap="3" minW="0" fontSize="sm" color="fg">
        {said}
        {bar}
        {shared}
      </Flex>
    );
  }

  return (
    <Stack gap="1.5" minW="0">
      <Flex align="baseline" justify="space-between" gap="2">
        {said}
        {shared}
      </Flex>
      {bar}
    </Stack>
  );
}
