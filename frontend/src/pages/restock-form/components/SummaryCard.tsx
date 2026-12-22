import { useTranslation } from "react-i18next";
import { Text } from "@chakra-ui/react";

import { MoneySummary } from "../../../features/restock/MoneySummary";
import { type LineDraft, lineMoney, perPiece, toQty, totals } from "../draft";

// THE MONEY, as the selling team agrees to it: each line at its typed total, the goods, the shipping it paid, and their
// sum — drawn by the shared MoneySummary, which Kirim Ulang draws too. Never the courier's charge at the door — that is
// the warehouse's, entered at accept and owed back as its own debt (the-couriers-charge-stays-out-of-total), and the
// card says so rather than leaving somebody to wonder why the accepted restock later shows a number this one did not.
export function SummaryCard({ lines, shippingCost }: { lines: LineDraft[]; shippingCost: string }) {
  const { t } = useTranslation();
  const { shipping } = totals(lines, shippingCost);

  return (
    <MoneySummary
      lines={lines.map((line) => ({
        key: line.productId.toString(),
        name: line.name || line.productCode,
        count: toQty(line.count),
        perPiece: perPiece(line),
        money: lineMoney(line),
      }))}
      shipping={shipping}
      foot={
        <Text fontSize="xs" color="fg.muted" data-testid="restock-summary-courier-note">
          {t("restock.form.summary.courierNote")}
        </Text>
      }
      testId="restock-summary"
    />
  );
}
