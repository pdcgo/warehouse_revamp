import { useTranslation } from "react-i18next";
import { Text } from "@chakra-ui/react";

import { MoneySummary } from "../../../features/restock/MoneySummary";
import { type LineDraft, type Priced, lineMoney, perPiece, toQty, totals } from "../draft";

// THE MONEY, as the selling team agrees to it: each line at its typed total, the goods, the shipping it paid, and their
// sum — drawn by the shared MoneySummary, which Kirim Ulang draws too. Never the courier's charge at the door — that is
// the warehouse's, entered at accept and owed back as its own debt (the-couriers-charge-stays-out-of-total), and the
// card says so rather than leaving somebody to wonder why the accepted restock later shows a number this one did not.
//
// A CREATED BATCH (`priced` "unit", the-selling-owner-creates-a-batch, point 5 part 2: *the summary of goods only*) has no
// shipping and no courier: each line at its unit price × its count, and the total is the goods — MoneySummary draws no
// shipping row without one, and no word on the courier's charge, which a batch with no parcel never meets.
export function SummaryCard({
  lines,
  shippingCost,
  priced = "total",
}: {
  lines: LineDraft[];
  shippingCost: string;
  priced?: Priced;
}) {
  const { t } = useTranslation();
  const { shipping } = totals(lines, shippingCost, priced);

  return (
    <MoneySummary
      lines={lines.map((line) => ({
        key: line.productId.toString(),
        name: line.name || line.productCode,
        count: toQty(line.count),
        perPiece: perPiece(line, priced),
        money: lineMoney(line, priced),
      }))}
      shipping={priced === "unit" ? undefined : shipping}
      foot={
        priced === "unit" ? undefined : (
          <Text fontSize="xs" color="fg.muted" data-testid="restock-summary-courier-note">
            {t("restock.form.summary.courierNote")}
          </Text>
        )
      }
      testId="restock-summary"
    />
  );
}
