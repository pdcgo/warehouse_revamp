import { useTranslation } from "react-i18next";
import { Box, Button, Flex, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { ClipboardList, Eye } from "lucide-react";

import { OpnamePlanBadge, OpnameScopeBadges } from "../../../features/opname/OpnameBadges";
import { OpnameProgress } from "../../../features/opname/OpnameProgress";
import type { OpnameSession } from "../../../gen/warehouse/inventory/v1/opname_pb";

/**
 * THE COUNT UNDER WAY, over the history — a warehouse runs one at a time (one-active-count-per-warehouse), and it is what
 * the crew opens this page for:
 *
 *   Opname #15                                                   [👁 Buka] [🗒 Hitung]
 *   [Semua rak] [3 rak] [5 produk]
 *   3 / 6 baris                                                                    50%
 *   ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░
 *
 * On the palest main tone, so it stands apart from the history. On a phone the badges stand at the title's right
 * and the buttons are two halves of the card's foot.
 * Why no other count can be planned is Opname Baru's to say.
 */
export function ActiveOpnameCard({
  session,
  phone,
  onCount,
  onOpen,
}: {
  session: OpnameSession;
  phone: boolean;
  /** Hitung — not given to whoever only reads. */
  onCount?: () => void;
  /** The watch page — the manager's; staff are not given it. */
  onOpen?: () => void;
}) {
  const { t } = useTranslation();

  const title = (
    <Text textStyle="md" fontWeight="bold" whiteSpace="nowrap">
      {t("opnameSession.detail.title", { id: session.id.toString() })}
    </Text>
  );

  const badges = (
    <HStack gap={phone ? "1" : "1.5"} wrap="wrap" justify={phone ? "flex-end" : undefined}>
      <OpnamePlanBadge plan={session.plan} />
      <OpnameScopeBadges session={session} tone="brand" />
    </HStack>
  );

  const buttons = (onOpen || onCount) && (
    <HStack gap="2" flexShrink={0} w={phone ? "full" : undefined}>
      {onOpen && (
        <Button variant="outline" colorPalette="brand" bg="bg" flex={phone ? "1" : undefined} onClick={onOpen} data-testid="opname-active-open">
          <Icon as={Eye} boxSize="4" />
          {t("opnameSession.active.open")}
        </Button>
      )}
      {onCount && (
        <Button colorPalette="brand" flex={phone ? "1" : undefined} onClick={onCount} data-testid="opname-active-count">
          <Icon as={ClipboardList} boxSize="4" />
          {t("opnameSession.active.count")}
        </Button>
      )}
    </HStack>
  );

  return (
    <Box borderWidth="1px" borderColor="brand.muted" bg="brand.subtle" borderRadius="l3" p="4" data-testid="opname-active-session">
      <Stack gap="3">
        <Flex align="center" justify="space-between" gap="3">
          {phone ? (
            <>
              {title}
              {badges}
            </>
          ) : (
            <>
              <Stack gap="1.5" minW="0">
                {title}
                {badges}
              </Stack>
              {buttons}
            </>
          )}
        </Flex>

        <Box data-testid="opname-active-progress">
          <OpnameProgress counted={session.countedRowCount} rows={session.rowCount} percent />
        </Box>

        {phone && buttons}
      </Stack>
    </Box>
  );
}
