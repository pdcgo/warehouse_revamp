import { useTranslation } from "react-i18next";
import { Badge, Box, HStack, Icon, Span, Stack, Table, Text } from "@chakra-ui/react";
import { Grid3x3 } from "lucide-react";

import { OpnameProgress } from "../../../features/opname/OpnameProgress";
import type { OpnameRack } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { ROW_OPENS } from "../../../lib/motion";
import { rackStateOf, useRackWords } from "./RackTile";

// THE RACKS TO COUNT — a row each: its code over its name, how far its count has got, its state. A row opens its rack. A phone draws a
// tile each instead (RackTile).
//
//   Rak                  │ Dihitung                │ Status
//   ▦ A-01-1             │ 1 / 3 produk       33%  │ Sedang dihitung
//     Aisle A bawah      │ ▓▓▓▓▓▓░░░░░░░░░░░░░     │
export function RackTable({
  racks,
  names,
  onPick,
}: {
  racks: OpnameRack[];
  /** Rack id → its name; one with none shows its code alone. */
  names: Record<string, string> | undefined;
  onPick: (rack: OpnameRack) => void;
}) {
  const { t } = useTranslation();
  const wordsOf = useRackWords();

  return (
    // The table scrolls inside its own box, never the page.
    <Box overflowX="auto" w="full" maxW="full" minW="0">
      <Table.Root size="sm" data-testid="opname-count-racks-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("opnameSession.count.rack")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("opnameSession.table.progress")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("opnameSession.table.status")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {racks.map((rack) => {
            const state = rackStateOf(rack);
            const name = names?.[rack.placementId.toString()];

            return (
              <Table.Row
                key={rack.placementId.toString()}
                {...ROW_OPENS}
                onClick={() => onPick(rack)}
                data-testid={`opname-count-rack-${rack.placementId}`}
              >
                <Table.Cell w="35%">
                  <HStack gap="2">
                    <Icon as={Grid3x3} boxSize="4" color="fg.muted" flexShrink={0} />
                    <Stack gap="0" minW="0">
                      <Span fontWeight="bold" whiteSpace="nowrap">
                        {rack.code}
                      </Span>
                      {name && (
                        <Text fontSize="xs" color="fg.muted" lineClamp={1} data-testid={`opname-count-rack-name-${rack.placementId}`}>
                          {name}
                        </Text>
                      )}
                    </Stack>
                  </HStack>
                </Table.Cell>
                {/* The bar is short however wide the column — a rack holds a handful of products. */}
                <Table.Cell w="35%" py="3">
                  <Box w="13rem">
                    <OpnameProgress
                      percent={rack.rowCount > 0n}
                      counted={rack.countedRowCount}
                      rows={rack.rowCount}
                      words={wordsOf(rack)}
                      testId={`opname-count-rack-progress-${rack.placementId}`}
                    />
                  </Box>
                </Table.Cell>
                <Table.Cell>
                  <Badge colorPalette={state.color} data-testid={`opname-count-rack-state-${rack.placementId}`}>
                    {t(state.key)}
                  </Badge>
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}
