import { useTranslation } from "react-i18next";
import { Badge, Flex, Icon } from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";

import { RackPill, UnitsCircle } from "../inventory/RackPill";

/** One rack to take from, and how many. */
export interface RackStackEntry {
  /** 0 = the unplaced pile. */
  rackId: bigint;
  rackCode: string;
  quantity: number | bigint;
}

// WHERE TO WALK FOR ONE LINE — every rack it is taken from, each with its quantity, never one chosen on the reader's
// behalf (#135/#151): two racks are two stops. A RACK IS A PILL with the racks menu's icon before it
// (a-rack-is-a-pill-with-the-rack-icon): its code, bold, its NAME beside it when it has one
// (a-rack-is-its-code-with-its-name-under, its one-line form), its units in a filled circle — blue, side by side and
// wrapping. The unplaced pile is a pill by its name — *Diproses* — and units no take recorded a rack for — an order placed
// before stock was integrated (#149) — a pill in words, *Tidak ada*, never a blank, which would read as "we forgot"; both
// in the warning tone, as the pick's summary counts them (the words are `picking.table.unplaced` / `noRecordedShelf`,
// which the custom shipment's pick card shares).
//
// ON A PHONE THE CODE ALONE — the name is left off the pill, which is narrow there, and kept as its title. A JS breakpoint,
// as every phone arrangement is.
//
// Read by the pick pages' cards — an order's, a transfer's — and the warehouse order page's Barang; each rack is the
// shared `RackPill`.
export function RackStack({
  racks,
  rackNames,
  unrecorded = 0,
  rackTestId,
  noRackTestId,
}: {
  racks: readonly RackStackEntry[];
  /** Rack id → name, from the warehouse's RackList; a rack it has not answered for shows its code alone. */
  rackNames: ReadonlyMap<string, string>;
  /** Units with no recorded rack, said after the racks — or alone when there are none. */
  unrecorded?: number;
  rackTestId: (rackId: bigint) => string;
  /** The "no recorded rack" pill's test id. */
  noRackTestId: string;
}) {
  const { t } = useTranslation();

  return (
    <Flex gap="1.5" wrap="wrap" align="center">
      {racks.map((entry) => {
        const unplaced = entry.rackId === 0n;

        return (
          <RackPill
            key={`${entry.rackId}-${entry.rackCode}`}
            label={unplaced ? t("picking.table.unplaced") : entry.rackCode}
            rackCode={unplaced ? "" : entry.rackCode}
            name={unplaced ? "" : (rackNames.get(entry.rackId.toString()) ?? "")}
            quantity={entry.quantity}
            warning={unplaced}
            tone="primary"
            testId={rackTestId(entry.rackId)}
          />
        );
      })}
      {(racks.length === 0 || unrecorded > 0) && (
        <Badge
          variant="surface"
          colorPalette="warning"
          size="md"
          rounded="full"
          ps="2.5"
          pe={unrecorded > 0 ? "0.5" : "2.5"}
          gap="1.5"
          data-testid={noRackTestId}
          data-quantity={unrecorded || undefined}
        >
          <Icon as={TriangleAlert} boxSize="3.5" />
          {t("picking.table.noRecordedShelf")}
          {unrecorded > 0 && (
            <>
              {" "}
              <UnitsCircle units={unrecorded} />
            </>
          )}
        </Badge>
      )}
    </Flex>
  );
}

