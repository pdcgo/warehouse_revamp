import { useTranslation } from "react-i18next";
import { Printer } from "lucide-react";

import { BoxStatCard, BoxStatCards } from "../../../features/inventory/BoxStatCards";
import { useRackCodes } from "../../../features/racks/queries";
import type { BoxTotals } from "../../../features/receiving/draft";

// WHAT THIS PARCEL IS, AT THE TOP OF THE PAGE (the-return-accept-keeps-its-summary-on-top) — Accept Delivery's five cards,
// the same component, words and colouring (the-return-summary-is-the-restocks-five-cards):
//
//   [Produk 3 · 4 pcs dipesan] [Datang 3 pcs · dari 4 dipesan] [Baik 2 pcs · A-01-1 × 1 · B-02-1 × 1]
//   [Rusak 1 pcs · dibuang] [Kurang 1 pcs] [Label dicetak 2 pcs]      ← the last only with a borrowed line
//
//   Datang   sound + broken — what is in the parcel
//   Baik     the sound units, onto this warehouse's racks — its line names them, "into stock" until one is picked
//   Rusak    thrown away at the door, always (a-broken-returned-unit-is-thrown-away-at-the-door)
//   Kurang   not in the parcel (a-short-return-is-missing-at-the-door)
//   Label    one per sound unit of a borrowed line (a-returned-borrowed-unit-is-relabelled-at-the-accept)
//
// A return is counted from the start — every unit back and sound until the crew says otherwise — so its cards never
// read "not counted yet". A card is not a control: it moves as the crew types.
export function ReturnSummary({ totals, warehouseId }: { totals: BoxTotals; warehouseId: bigint }) {
  const { t } = useTranslation();
  const codes = useRackCodes({ warehouseId }).data ?? {};
  const racks = [...totals.byPlace.entries()];

  return (
    <BoxStatCards
      prefix="return-accept"
      counted={totals.products > 0}
      products={totals.products}
      ordered={totals.expected}
      received={totals.received}
      good={totals.good}
      broken={totals.broken}
      missing={totals.missing}
      goodLine={
        racks.length > 0 ? (
          <span data-testid="return-accept-summary-racks">
            {racks.map(([rack, n]) => `${codes[rack] ?? `#${rack}`} × ${n}`).join(" · ")}
          </span>
        ) : undefined
      }
      brokenLine={totals.broken > 0n ? t("picking.returnAccept.statThrown") : undefined}
    >
      {totals.relabelled > 0n && (
        <BoxStatCard
          label={t("picking.returnAccept.summaryLabels")}
          icon={Printer}
          count={Number(totals.relabelled)}
          line={t("picking.returnAccept.summaryLabelsHint")}
          testId="return-accept-stat-labels"
        />
      )}
    </BoxStatCards>
  );
}
