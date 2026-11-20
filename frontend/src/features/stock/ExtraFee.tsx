import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon, Stack, Text } from "@chakra-ui/react";
import { ImageIcon } from "lucide-react";

import { documentClient, rpcError } from "../../api/clients";
import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { toaster } from "../../components/feedback/Toaster";
import { formatRupiah } from "../../lib/money";

// The extra courier fee, with its note's photo when the warehouse attached one.
//
// The photo is a DOCUMENT ID (the warehouse's upload, shared with the selling team at Tandai Tiba), so its link is MINTED ON
// CLICK by the reading team — a signed URL minted on render would expire on an open page. A refusal is said in a toast.
export function ExtraFee({ restock, teamId }: { restock: Restock; teamId: bigint }) {
  const { t } = useTranslation();
  const [opening, setOpening] = useState(false);
  const documentId = restock.additionalShippingProofUrl ?? "";

  async function open() {
    setOpening(true);
    try {
      const res = await documentClient.getDownloadUrl({ teamId, documentId });
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    } finally {
      setOpening(false);
    }
  }

  return (
    <Stack gap="0" align="start" data-testid="restock-detail-extra-fee">
      <Text as="span" fontWeight="bold">
        {formatRupiah(restock.additionalShippingFee)}
      </Text>
      {documentId && (
        <Button size="xs" variant="ghost" loading={opening} data-testid="restock-detail-extra-fee-proof" onClick={open}>
          <Icon as={ImageIcon} boxSize="3" />
          {t("stock.restockDetail.facts.proof")}
        </Button>
      )}
    </Stack>
  );
}
