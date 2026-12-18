import type { ElementType, ReactNode } from "react";
import { Box, Flex, Icon, Stack, Text } from "@chakra-ui/react";

// ONE FACT OF A BATCH'S INFO, AS THE OWNER DREW IT (owner, with a picture, the-batch-info-reads-label-over-value) — the
// label quiet and plain, the value under it in bold, the facts
// parted by a thin line (the list's `separator`):
//
//   Dari
//   Restok #7
//   ─────────────
//   Diterima oleh
//   Dev Superuser
//
// EVERY DETAIL PAGE'S INFO reads this way (a-detail-info-is-label-over-value) — the batch's first, then the warehouse's
// order page, which is when it moved here from the batch page's own folder. The shared `Fact` (a bold 12px label over a
// plain value) stays for the pages not yet reworked.
// A value that is absent is a dash, as `Fact`'s: a missing value and an empty string read differently.
export const description =
  "One fact of a detail page's Info: a quiet label over its value in bold. Absent values read as a dash. Stack several with a thin line between them. With `icon`, a grey square holding it stands before the two — a phone's list of facts, found by its icon.";

export function InfoFact({
  label,
  icon,
  children,
}: {
  label: string;
  /** What the fact is about, in a grey square before it — a phone's list (the-phones-delivery-facts-are-a-list). */
  icon?: ElementType;
  children?: ReactNode;
}) {
  const empty = children === undefined || children === null || children === "";

  const fact = (
    <Stack gap="1" minW="0" flex={icon ? "1" : undefined}>
      {/* In a list by icons the name is a step under its value, which is 14px there (a-phones-text-is-a-size-up). */}
      <Text fontSize={icon ? "xs" : "sm"} color="fg.muted">
        {label}
      </Text>
      {empty ? (
        <Text color="fg.subtle">—</Text>
      ) : (
        <Box fontWeight="bold" minW="0">
          {children}
        </Box>
      )}
    </Stack>
  );

  if (!icon) return fact;

  return (
    <Flex gap="3" align="flex-start" minW="0">
      <Flex boxSize="10" flexShrink={0} align="center" justify="center" rounded="l2" bg="bg.muted" color="fg.muted">
        <Icon as={icon} boxSize="5" />
      </Flex>
      {fact}
    </Flex>
  );
}
