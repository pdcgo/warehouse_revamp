import { useTranslation } from "react-i18next";
import { Flex, Progress, Span, Stack, Text } from "@chakra-ui/react";

import { PickStateBadge, pickStateOf } from "./pickParts";

// HOW FAR THE COUNT IS — no card and no action: the work's name on the left, n / total on the right with its state beside it
// — the same three a card says, and no sentence when it is all counted. Under the bar, why the last scan was not taken.
export function PickProgress({
  label,
  pickedLabel,
  done,
  total,
  problem,
}: {
  /** The work — *Proses ambil*. */
  label: string;
  /** What a full count is called, where it is not *Diambil*. */
  pickedLabel?: string;
  done: number;
  total: number;
  /** Why the last scan was not taken — "" when it was. */
  problem: string;
}) {
  const { t } = useTranslation();
  const complete = total > 0 && done === total;

  return (
    <Stack gap="2" data-testid="pick-progress" data-done={done} data-total={total}>
      <Flex align="center" justify="space-between" gap="3">
        <Text fontWeight="bold">{label}</Text>
        <Flex align="center" gap="2">
          <Text fontWeight="bold" data-testid="pick-progress-value">
            {t("warehousePick.progress.value", { done, total })}
          </Text>
          {/* All of it taken keeps the id the line it replaced had (`pick-scan-complete`) — the tester's specs read it. */}
          <Span display="inline-flex" data-testid={complete ? "pick-scan-complete" : undefined}>
            <PickStateBadge state={pickStateOf(done, total)} pickedLabel={pickedLabel} testId="pick-progress-state" />
          </Span>
        </Flex>
      </Flex>
      <Progress.Root
        value={total > 0 ? Math.round((done / total) * 100) : 0}
        size="sm"
        shape="full"
        colorPalette={complete ? "success" : "brand"}
      >
        <Progress.Track>
          <Progress.Range />
        </Progress.Track>
      </Progress.Root>
      {problem && (
        <Text color="error.fg" fontSize="sm" fontWeight="bold" data-testid="pick-scan-problem">
          {problem}
        </Text>
      )}
    </Stack>
  );
}
