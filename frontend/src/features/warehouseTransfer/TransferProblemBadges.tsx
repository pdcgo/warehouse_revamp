import { useTranslation } from "react-i18next";
import { Badge, HStack } from "@chakra-ui/react";

import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { brokenOf, missingOf } from "./summary";

/**
 * WHAT THE COUNT FOUND WRONG — *kurang N*, *rusak N* after the status, on both transfer lists (a row's status cell, a
 * phone's card), as the restock lists badge theirs. Only ever on a counted transfer; nothing when it came whole.
 */
export function TransferProblemBadges({ transfer }: { transfer: WarehouseTransfer }) {
  const { t } = useTranslation();
  if (transfer.status !== WarehouseTransferStatus.ACCEPTED) return null;

  const missing = transfer.items.reduce((sum, item) => sum + missingOf(item), 0n);
  const broken = transfer.items.reduce((sum, item) => sum + brokenOf(item), 0n);
  if (missing <= 0n && broken <= 0n) return null;

  return (
    <HStack gap="1">
      {missing > 0n && (
        <Badge colorPalette="warning" data-testid={`transfer-missing-${transfer.id}`}>
          {t("restock.table.missingBadge", { count: Number(missing) })}
        </Badge>
      )}
      {broken > 0n && (
        <Badge colorPalette="warning" data-testid={`transfer-broken-${transfer.id}`}>
          {t("restock.tags.brokenBadge", { count: Number(broken) })}
        </Badge>
      )}
    </HStack>
  );
}
