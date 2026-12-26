import { useTranslation } from "react-i18next";
import { Badge, HStack, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Grid3x3 } from "lucide-react";

import { OpnameProgress } from "../../../features/opname/OpnameProgress";
import type { OpnameRack } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { PRESSABLE } from "../../../lib/motion";

/** How a rack's count stands: nothing on it in the system, not started, under way, or every product in. */
export function rackStateOf(rack: OpnameRack): { key: string; color: string } {
  if (rack.rowCount === 0n) return { key: "opnameSession.count.rackState.empty", color: "gray" };
  if (rack.countedRowCount === rack.rowCount) return { key: "opnameSession.count.rackState.done", color: "success" };
  if (rack.countedRowCount > 0n) return { key: "opnameSession.count.rackState.inProgress", color: "info" };

  return { key: "opnameSession.count.rackState.notStarted", color: "gray" };
}

/** What a rack's progress says: its products counted over its products, or that the system has none there. */
export function useRackWords(): (rack: OpnameRack) => string {
  const { t } = useTranslation();

  return (rack) =>
    rack.rowCount === 0n
      ? t("opnameSession.count.rackEmpty")
      : t("opnameSession.count.rackProgress", { counted: rack.countedRowCount.toString(), rows: rack.rowCount.toString() });
}

// ONE RACK on a phone, as a tile: its code over its name, and its state, then how far its count has got. A tap opens it. A desktop reads
// the racks in a table (RackTable).
export function RackTile({ rack, name, onPick }: { rack: OpnameRack; name?: string; onPick: () => void }) {
  const { t } = useTranslation();
  const words = useRackWords()(rack);
  const state = rackStateOf(rack);

  return (
    <Stack
      gap="3"
      p="4"
      minW="0"
      borderWidth="1px"
      borderRadius="md"
      {...PRESSABLE}
      onClick={onPick}
      data-testid={`opname-count-rack-${rack.placementId}`}
    >
      <HStack justify="space-between" gap="2">
        <HStack gap="2" minW="0">
          <Icon as={Grid3x3} boxSize="4" color="fg.muted" flexShrink={0} />
          <Stack gap="0" minW="0">
            <Span fontWeight="bold" fontSize="lg" truncate>
              {rack.code}
            </Span>
            {name && (
              <Text fontSize="xs" color="fg.muted" truncate data-testid={`opname-count-rack-name-${rack.placementId}`}>
                {name}
              </Text>
            )}
          </Stack>
        </HStack>
        <Badge colorPalette={state.color} flexShrink={0} data-testid={`opname-count-rack-state-${rack.placementId}`}>
          {t(state.key)}
        </Badge>
      </HStack>
      <OpnameProgress
        counted={rack.countedRowCount}
        rows={rack.rowCount}
        words={words}
        testId={`opname-count-rack-progress-${rack.placementId}`}
      />
    </Stack>
  );
}
