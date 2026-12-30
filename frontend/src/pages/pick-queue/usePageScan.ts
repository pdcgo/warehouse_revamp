import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import { lookupLabel } from "../../features/picking/labelLookup";
import { useScannerEvents } from "../../features/picking/useScannerEvents";
import { useWarehouseStatusLabel } from "../../features/picking/WarehouseStatusBadge";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { type BeepKind, beep } from "../../lib/beep";
import { soundOfInvalid } from "./components/PackScanDialog";
import { VALIDATE_STATUSES, canValidate } from "../../features/picking/steps";
import { aLayerIsOpen } from "./useActiveRow";

/**
 * A RESI SCANNED ON THE PAGE ITSELF, with nothing open over it, opens that order's Validasi:
 *
 *   scan ──▶ lookupLabel (this warehouse's orders: tracking number · marketplace ref · id)
 *              ├ one live order, Pengambilan or Pengemasan → `onFound`
 *              ├ one at any other status                   → its sound, and where it is
 *              ├ several                                   → none opens (two-orders-on-one-label-are-shown-not-chosen)
 *              └ none / only cancelled                     → the wrong sound, and the code
 *
 * Whatever is open over the list keeps the scanner to itself, and a field being typed in keeps its keys (useScannerEvents).
 */
export function usePageScan({
  warehouseId,
  enabled,
  onFound,
}: {
  warehouseId: bigint | undefined;
  /** Whether this person may move orders here. */
  enabled: boolean;
  onFound: (order: Order) => void;
}) {
  const { t } = useTranslation();
  const statusLabel = useWarehouseStatusLabel();
  // The newest scan wins: an answer to an earlier one — or to another team's, or after the page is left — is dropped.
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [warehouseId],
  );

  function refuse(sound: BeepKind, title: string, description?: string) {
    beep(sound);
    toaster.create({ type: "error", title, description });
  }

  async function scan(code: string) {
    if (warehouseId === undefined || aLayerIsOpen()) return;

    const ask = ++latest.current;
    // Something was opened while it was asked: that has the scanner now.
    const dropped = () => ask !== latest.current || aLayerIsOpen();

    try {
      const { live, cancelled } = await lookupLabel(warehouseId, code);
      if (dropped()) return;

      const order = live[0] ?? cancelled[0];
      if (!order) {
        refuse("wrong", t("warehouseOrders.scanLabel.none", { code }));
      } else if (live.length > 1) {
        refuse(soundOfInvalid(undefined), t("warehouseOrders.scanLabel.several", { code }));
      } else if (!canValidate(order.status)) {
        refuse(
          soundOfInvalid(order),
          t("warehousePick.validate.notNow.title", { ref: `#${order.id}` }),
          t("warehousePick.validate.notNow.hint", {
            status: statusLabel(order.status),
            from: VALIDATE_STATUSES.map(statusLabel).join(" / "),
          }),
        );
      } else {
        beep("correct");
        onFound(order);
      }
    } catch (err) {
      if (!dropped()) refuse("wrong", t("warehouseOrders.scanLabel.failed"), rpcError(err));
    }
  }

  useScannerEvents((code) => void scan(code), enabled && warehouseId !== undefined);
}
