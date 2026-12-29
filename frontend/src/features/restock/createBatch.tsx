import { useTranslation } from "react-i18next";
import { Alert, Stack, Text } from "@chakra-ui/react";

import { BatchKindBadge } from "../inventory/BatchSource";
import { lossClaim } from "./createBatchRules";

// CREATE BATCH, THE SCREEN SIDE (the-selling-owner-creates-a-batch, docs/business/inventory/batch_decision.md) — the selling
// team's Owner creates a batch: a restock of its own kind that names no paying account and moves no money, received by the
// warehouse at Terima as any restock, one batch per line at the unit price the Owner typed. How a list shows one and what
// its form says beside an open loss — in one place, so the screens that draw it cannot disagree. Who may, and what a line
// claims back first, are createBatchRules.ts (re-exported here).
//
// LIVE (#561): the form at `/products/batches/new` creates one through RestockRequestCreate's `kind`, its open-loss notice
// reads CreatedBatchOpenLosses, and a created batch's edit and cancel follow `RestockRequest.kind`; the restock lists draw
// a row as one from that same kind (isCreatedBatch), the batch lists from the batch's origin (BatchSource).

export { canCreateBatch, isCreatedBatch, lossClaim } from "./createBatchRules";

/**
 * WHERE THE PARCEL WOULD BE (point 5 part 3) — a created batch's *Pengiriman*: the teal *Buat Batch* badge over *tanpa
 * pengiriman*. No courier, no resi, no Order ID: nothing travels, the goods already stand in the warehouse. The badge is
 * the batch source's own (BatchKindBadge), so a created batch looks the same on the restock lists and the batch lists.
 */
export function CreatedBatchParcel({ testId }: { testId: string }) {
  const { t } = useTranslation();

  return (
    <Stack gap="0.5" align="start" minW="0" data-testid={testId}>
      <BatchKindBadge kind="create" testId={`${testId}-badge`} />
      <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`${testId}-none`}>
        {t("restock.createBatch.noParcel")}
      </Text>
    </Stack>
  );
}

/** An open loss of a product in a warehouse — what its team still owes back there (a-surplus-claims-the-oldest-loss-first). */
export interface OpenLoss {
  /** The team's lost units of this product in this warehouse that no found has claimed back (CreatedBatchOpenLosses). */
  units: number;
  warehouseName: string;
}

/**
 * THE OPEN-LOSS NOTICE, UNDER ITS LINE (point 7, point 5 part 2) — amber, before the form is sent:
 *
 *   ⚠ 3 unit hilang di Gudang Pusat masih terbuka — diklaim dulu ke batch asalnya. 21 unit sisanya jadi batch baru.
 *
 * The second sentence follows the count typed: what is left for the new batch, or that this line makes none. Both counted
 * sentences have English `_one` / `_other` forms — 1 *unit … is*, 2 *units … are* (#566).
 */
export function OpenLossNotice({ loss, count, testId }: { loss: OpenLoss; count: number; testId: string }) {
  const { t } = useTranslation();
  const { rest } = lossClaim(count, loss.units);
  const opening = t("restock.createBatch.openLoss", { count: loss.units, warehouse: loss.warehouseName });
  const after =
    count <= 0 ? "" : rest > 0 ? t("restock.createBatch.openLossRest", { count: rest }) : t("restock.createBatch.openLossNone");

  return (
    <Alert.Root status="warning" alignItems="start" data-testid={testId}>
      <Alert.Indicator />
      <Alert.Description data-testid={`${testId}-text`}>{after ? `${opening} ${after}` : opening}</Alert.Description>
    </Alert.Root>
  );
}
