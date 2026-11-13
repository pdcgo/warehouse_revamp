import { useTranslation } from "react-i18next";
import { Link, Stack, Text } from "@chakra-ui/react";

import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { formatRupiah } from "../../lib/money";

// The extra courier fee, with its note's photo when the warehouse attached one.
export function ExtraFee({ restock }: { restock: Restock }) {
  const { t } = useTranslation();
  return (
    <Stack gap="0" data-testid="restock-detail-extra-fee">
      <Text as="span" fontWeight="bold">
        {formatRupiah(restock.additionalShippingFee)}
      </Text>
      {restock.additionalShippingProofUrl && (
        <Link href={restock.additionalShippingProofUrl} target="_blank" rel="noreferrer" fontSize="xs" colorPalette="brand">
          {t("stock.restockDetail.facts.proof")}
        </Link>
      )}
    </Stack>
  );
}
