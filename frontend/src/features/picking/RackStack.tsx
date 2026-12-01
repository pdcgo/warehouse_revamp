import { useTranslation } from "react-i18next";
import { Badge, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Grid3x3, TriangleAlert } from "lucide-react";

/** One rack to take from, and how many. */
export interface RackStackEntry {
  /** 0 = the unplaced pile. */
  rackId: bigint;
  rackCode: string;
  quantity: number | bigint;
}

// WHERE TO WALK FOR ONE LINE — every rack it is taken from, each with its quantity, never one chosen on the reader's
// behalf (#135/#151): two racks are two stops. A rack is its code, bold, with its NAME beside or under it when it has one
// (a-rack-is-its-code-with-its-name-under); the unplaced pile by its name. Units no take recorded a rack for — an order
// placed before stock was integrated (#149) — are said in words, never left blank, which would read as "we forgot".
//
// Read by the warehouse's order page (one rack a line, stacked) and the pick page's cards (`pills` — a PILL PER RACK with
// the racks menu's icon before it, side by side and wrapping, so a card stays short; owner: *"untuk rack buat pill per
// rack dengan icon rack di depannya"*). The unplaced pile and the units with no recorded rack are pills in the warning
// tone, as the pick's summary counts them.
export function RackStack({
  racks,
  rackNames,
  unrecorded = 0,
  rackTestId,
  noRackTestId,
  pills = false,
}: {
  racks: readonly RackStackEntry[];
  /** Rack id → name, from the warehouse's RackList; a rack it has not answered for shows its code alone. */
  rackNames: ReadonlyMap<string, string>;
  /** Units with no recorded rack, said after the racks — or alone when there are none. */
  unrecorded?: number;
  rackTestId: (rackId: bigint) => string;
  /** The "no recorded rack" line's test id. */
  noRackTestId: string;
  /** A pill per rack, side by side and wrapping — for a card. */
  pills?: boolean;
}) {
  const { t } = useTranslation();

  const noRackLabel = (count: number) => `${t("picking.table.noRecordedShelf")}${count > 0 ? ` ×${count}` : ""}`;

  if (pills) {
    return (
      <Flex gap="1.5" wrap="wrap" align="center">
        {racks.map((entry) => {
          const unplaced = entry.rackId === 0n;
          const name = unplaced ? "" : (rackNames.get(entry.rackId.toString()) ?? "");

          return (
            <Badge
              key={`${entry.rackId}-${entry.rackCode}`}
              variant="surface"
              colorPalette={unplaced ? "warning" : "gray"}
              size="md"
              rounded="full"
              px="2.5"
              gap="1.5"
              data-testid={rackTestId(entry.rackId)}
              data-rack-code={unplaced ? "" : entry.rackCode}
              data-quantity={entry.quantity.toString()}
            >
              <Icon as={Grid3x3} boxSize="3.5" />
              <Span fontWeight="bold">{unplaced ? t("picking.table.unplaced") : entry.rackCode}</Span>
              {name && (
                <Span fontSize="xs" color="fg.muted">
                  {name}
                </Span>
              )}
              <Span color="fg.muted">×{entry.quantity.toString()}</Span>
            </Badge>
          );
        })}
        {(racks.length === 0 || unrecorded > 0) && (
          <Badge
            variant="surface"
            colorPalette="warning"
            size="md"
            rounded="full"
            px="2.5"
            gap="1.5"
            data-testid={noRackTestId}
            data-quantity={unrecorded || undefined}
          >
            <Icon as={TriangleAlert} boxSize="3.5" />
            {noRackLabel(unrecorded)}
          </Badge>
        )}
      </Flex>
    );
  }

  const noRack = (count: number) => (
    <Flex align="center" gap="1" color="fg.muted" data-testid={noRackTestId} data-quantity={count || undefined}>
      <Icon as={TriangleAlert} boxSize="4" />
      <Text fontSize="sm">{noRackLabel(count)}</Text>
    </Flex>
  );

  if (racks.length === 0) return noRack(unrecorded);

  return (
    <Stack gap="1.5">
      {racks.map((entry) => {
        const name = entry.rackId === 0n ? "" : (rackNames.get(entry.rackId.toString()) ?? "");
        const code = entry.rackId === 0n ? t("picking.table.unplaced") : entry.rackCode;

        return (
          <Flex
            key={`${entry.rackId}-${entry.rackCode}`}
            align="flex-start"
            gap="2"
            data-testid={rackTestId(entry.rackId)}
            data-rack-code={entry.rackId === 0n ? "" : entry.rackCode}
            data-quantity={entry.quantity.toString()}
          >
            <Stack gap="0" minW="0">
              <Text fontWeight="bold" fontSize="sm">
                {code}
              </Text>
              {name && (
                <Text fontSize="xs" color="fg.muted" truncate>
                  {name}
                </Text>
              )}
            </Stack>
            <Text fontSize="sm" color="fg.muted" flexShrink={0}>
              ×{entry.quantity.toString()}
            </Text>
          </Flex>
        );
      })}
      {unrecorded > 0 && noRack(unrecorded)}
    </Stack>
  );
}
