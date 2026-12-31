import { type ReactNode, useState } from "react";
import { Box, Flex, HStack, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { UserRound, Users } from "lucide-react";

import { type RowMenuItem, RowMenuSheet } from "../../../components/chrome/RowMenu";
import { RackPill } from "../../../features/inventory/RackPill";
import type { FoundRequest } from "../../../gen/warehouse/inventory/v1/found_request_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { PRESSABLE } from "../../../lib/motion";
import { useHold } from "../../../lib/useHold";
import { isWithdrawn } from "./found";
import { FoundKinds, FoundSource } from "./FoundRequestParts";
import { FoundRequestStatusBadge } from "./FoundRequestStatusBadge";

/**
 * A FOUND ON A PHONE (a-phone-reads-each-line-as-a-block):
 *
 *   #301 [Menunggu]
 *   [img] Beras Pandan Wangi 5kg
 *         SKU-BERAS-5K ⧉
 *   👥 Toko Melati                      (▦ B-02-1 ④)
 *   👤 Budi Santoso                      10 Nov 09:12
 *   [Klaim hilang] [Stok baru]
 *
 * A TAP OPENS ITS RINCIAN, where the money, who decided it, the reason and Setujui / Tolak are; a hold opens the acts at
 * once, as every phone card with acts (a-phone-card-with-acts-is-held-for-them).
 */
export function FoundPhoneBlock({
  request: r,
  product,
  team,
  reportedBy,
  withBlock,
  menuTitle,
  items,
  onOpen,
}: {
  request: FoundRequest;
  /** The product, as the table's cell draws it. */
  product: ReactNode;
  team: string;
  reportedBy: string;
  /** Says beside the status what holds it back — to a reader who approves. */
  withBlock: boolean;
  menuTitle: string;
  items: RowMenuItem[];
  onOpen: () => void;
}) {
  const [acts, setActs] = useState(false);
  const holds = items.length > 0;
  const hold = useHold(holds ? () => setActs(true) : undefined);

  return (
    <>
      <Stack
        gap="2.5"
        p="4"
        minW="0"
        borderWidth="1px"
        borderRadius="md"
        {...PRESSABLE}
        {...hold}
        onClick={onOpen}
        data-testid={`found-request-${r.id}`}
      >
        <HStack gap="2" minW="0" wrap="wrap">
          <Text fontWeight="bold">#{r.id.toString()}</Text>
          <FoundRequestStatusBadge status={r.status} withdrawn={isWithdrawn(r)} />
          <FoundSource request={r} withBlock={withBlock} />
        </HStack>

        {product}

        <Stack gap="1.5" fontSize="xs">
          <Flex align="center" justify="space-between" gap="3">
            <Flex align="center" gap="1.5" minW="0" data-testid={`found-request-owner-${r.id}`}>
              <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
              <Span truncate>{team}</Span>
            </Flex>
            <Box flexShrink={0}>
              <RackPill label={r.rackCode} quantity={r.stockCount} small testId={`found-request-rack-${r.id}`} />
            </Box>
          </Flex>
          <Flex align="center" justify="space-between" gap="3" data-testid={`found-request-reported-${r.id}`}>
            <Flex align="center" gap="1.5" minW="0">
              <Icon as={UserRound} boxSize="3.5" color="fg.muted" flexShrink={0} />
              <Span truncate>{reportedBy}</Span>
            </Flex>
            <Span color="fg.muted" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(r.reportedAtUnix)}>
              {formatUnixDateTimeShort(r.reportedAtUnix)}
            </Span>
          </Flex>
        </Stack>

        <FoundKinds request={r} />
      </Stack>

      {/* Beside the block, never in it: a click in the sheet must not open the Rincian. */}
      {holds && (
        <RowMenuSheet title={menuTitle} items={items} open={acts} onOpenChange={setActs} menuTestId={`found-request-row-menu-${r.id}`} />
      )}
    </>
  );
}
