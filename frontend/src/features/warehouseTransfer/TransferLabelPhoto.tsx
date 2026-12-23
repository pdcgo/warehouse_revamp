import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon, Span } from "@chakra-ui/react";
import { ImageIcon } from "lucide-react";

import { rpcError, warehouseTransferClient } from "../../api/clients";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { toaster } from "../../components/feedback/Toaster";

/**
 * The photo of the label A attached at ship (WarehouseTransferShip stores its document id as `receipt_file`).
 *
 * EVERY SIDE OPENS IT (every-side-of-a-transfer-opens-its-label-photo): A whose upload it is, B matching the parcel at its
 * door, and the selling team that owns the transfer — all through inventory's WarehouseTransferLabelPhoto, which checks
 * the reader is a side of the transfer and has document_service sign A's file in-process. Nothing is shared, so
 * GetDownloadUrl as B or the seller would be NotFound. The URL is minted on click, never on render (a signed link would
 * expire on an open page); a refusal is said in a toast.
 */
export function TransferLabelPhoto({ transfer, teamId }: { transfer: WarehouseTransfer; teamId: bigint }) {
  const { t } = useTranslation();
  const [opening, setOpening] = useState(false);
  const documentId = transfer.receiptFile;

  if (!documentId) {
    return <Span color="fg.muted">{t("warehouseTransfer.detail.noLabelPhoto")}</Span>;
  }

  async function open() {
    setOpening(true);

    try {
      const res = await warehouseTransferClient.warehouseTransferLabelPhoto({ teamId, transferId: transfer.id });
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    } finally {
      setOpening(false);
    }
  }

  return (
    <Button size="xs" variant="ghost" loading={opening} data-testid="transfer-detail-label-photo-open" onClick={open}>
      <Icon as={ImageIcon} boxSize="3" />
      {t("warehouseTransfer.detail.openLabelPhoto")}
    </Button>
  );
}
