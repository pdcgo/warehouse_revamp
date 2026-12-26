import { Box, Flex, HStack, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { UserRound } from "lucide-react";

import { OpnameDifferenceBadge, OpnamePlanBadge, OpnameScopeBadges, OpnameSessionStatusBadge } from "../../../features/opname/OpnameBadges";
import { OpnameProgress } from "../../../features/opname/OpnameProgress";
import { type OpnameSession, OpnameSessionStatus } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { PRESSABLE } from "../../../lib/motion";

/**
 * A COUNT ON A PHONE (a-phone-reads-each-line-as-a-block):
 *
 *   #12                               [Selesai]
 *   [Satu produk] [2 rak] [1 produk]    [1 selisih]
 *   2 / 2 baris
 *   ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
 *   👤 Dewi Lestari                6 Des 13:50
 */
export function OpnamePhoneBlock({
  session,
  by,
  showDifferences,
  onOpen,
}: {
  session: OpnameSession;
  /** Who planned it. */
  by: string;
  /** The rows that differ — the manager's to see (a-count-is-blind-then-revealed). */
  showDifferences: boolean;
  /** Not given where the reader has no page to open: staff, on a count that is over. */
  onOpen?: () => void;
}) {
  return (
    <Stack
      gap="2.5"
      p="4"
      minW="0"
      borderWidth="1px"
      borderRadius="md"
      {...(onOpen ? PRESSABLE : {})}
      onClick={onOpen}
      data-testid={`opname-session-row-${session.id}`}
    >
      <Stack gap="1.5">
        <Flex align="center" justify="space-between" gap="2">
          <Text fontWeight="bold">#{session.id.toString()}</Text>
          <OpnameSessionStatusBadge status={session.status} />
        </Flex>
        <HStack gap="1.5" wrap="wrap">
          <OpnamePlanBadge plan={session.plan} />
          <OpnameScopeBadges session={session} />
          {/* At the row's end, apart from what the count covers. */}
          {showDifferences && (session.differenceRowCount > 0n || session.status === OpnameSessionStatus.FINISH) && (
            <Box ms="auto">
              <OpnameDifferenceBadge session={session} />
            </Box>
          )}
        </HStack>
      </Stack>

      <Box fontSize="sm">
        <OpnameProgress counted={session.countedRowCount} rows={session.rowCount} testId={`opname-session-progress-${session.id}`} />
      </Box>

      <Flex align="center" justify="space-between" gap="3" fontSize="xs">
        <Flex align="center" gap="1.5" minW="0">
          <Icon as={UserRound} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate>{by}</Span>
        </Flex>
        <Span
          color="fg.muted"
          whiteSpace="nowrap"
          title={formatUnixDateTimeShortHover(session.createdAtUnix)}
          data-testid={`opname-session-when-${session.id}`}
        >
          {formatUnixDateTimeShort(session.createdAtUnix)}
        </Span>
      </Flex>
    </Stack>
  );
}
