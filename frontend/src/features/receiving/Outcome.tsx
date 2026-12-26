import { Badge, Flex, Spacer, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { IconHint } from "../../components/feedback/IconHint";
import { formatRupiahNumber } from "../../lib/money";

// A worked-out figure: its name, then the count in a pill paler than its ink — in its tone once it is there (good,
// broken, missing), grey while it is 0 or not counted — and, for a problem, what it cost in a grey badge under the
// pill: *−Rp 25.000*, the words on hover (owner, 2026-12-16, the-line-outcomes-are-pills-and-the-loss-a-grey-badge).
// Accept's line, and a rack's product as it is counted (CountRowWide).
export function Outcome({
  label,
  value,
  worth,
  worthHintKey,
  tone,
  testId,
  worthTestId,
}: {
  label: string;
  value: string;
  worth?: number;
  worthHintKey?: string;
  tone?: "success" | "error" | "warning" | "info";
  testId: string;
  worthTestId?: string;
}) {
  const { t } = useTranslation();

  return (
    <Flex align="flex-start" gap="2">
      <Text fontSize="sm" color={tone ? `${tone}.fg` : undefined} pt="0.5">
        {label}
      </Text>
      <Spacer />
      <Stack gap="1" align="flex-end">
        <Badge
          colorPalette={tone ?? "gray"}
          variant="subtle"
          rounded="full"
          minW="7"
          h="6"
          px="2"
          justifyContent="center"
          fontSize="sm"
          fontWeight="bold"
          data-tone={tone}
          data-testid={testId}
        >
          {value}
        </Badge>
        {worth !== undefined && worthHintKey && (
          <IconHint hint={t(worthHintKey, { value: formatRupiahNumber(worth) })} testId={`${worthTestId}-hint`}>
            <Badge colorPalette="gray" variant="subtle" tabIndex={0} whiteSpace="nowrap" data-testid={worthTestId}>
              {formatRupiahNumber(-worth)}
            </Badge>
          </IconHint>
        )}
      </Stack>
    </Flex>
  );
}
