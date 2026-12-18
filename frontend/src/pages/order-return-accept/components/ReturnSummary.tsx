import { useTranslation } from "react-i18next";
import { Printer } from "lucide-react";

import { BoxStatCard, BoxStatCards } from "../../../features/inventory/BoxStatCards";
import { useRackCodes } from "../../../features/racks/queries";

/** The accept's figures, summed over every line. */
export interface ReturnTotals {
  /** How many lines the parcel has — Produk. */
  products: number;
  ordered: number;
  sound: number;
  broken: number;
  missing: number;
  /** Units of borrowed lines going on a shelf — one label each. */
  labels: number;
  /** Sound units by rack id — what goes where. */
  byRack: Map<string, number>;
}

// WHAT THIS PARCEL IS, AT THE TOP OF THE PAGE (owner: *"aku ingin symmary di atas"*, *"pakai summary card saja"*,
// the-return-accept-keeps-its-summary-on-top) — Accept Delivery's five cards, the same component, words and colouring
// (owner: *"samakan seperti restock"*, *"sama pewarnaan pcs nya"*, the-return-summary-is-the-restocks-five-cards):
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
export function ReturnSummary({ totals, warehouseId }: { totals: ReturnTotals; warehouseId: bigint }) {
  const { t } = useTranslation();
  const codes = useRackCodes({ warehouseId }).data ?? {};
  const racks = [...totals.byRack.entries()].filter(([, n]) => n > 0);

  return (
    <BoxStatCards
      prefix="return-accept"
      counted={totals.products > 0}
      products={totals.products}
      ordered={BigInt(totals.ordered)}
      received={BigInt(totals.sound + totals.broken)}
      good={BigInt(totals.sound)}
      broken={BigInt(totals.broken)}
      missing={BigInt(totals.missing)}
      goodLine={
        racks.length > 0 ? (
          <span data-testid="return-accept-summary-racks">
            {racks.map(([rack, n]) => `${codes[rack] ?? `#${rack}`} × ${n}`).join(" · ")}
          </span>
        ) : undefined
      }
      brokenLine={totals.broken > 0 ? t("picking.returnAccept.statThrown") : undefined}
    >
      {totals.labels > 0 && (
        <BoxStatCard
          label={t("picking.returnAccept.summaryLabels")}
          icon={Printer}
          count={totals.labels}
          line={t("picking.returnAccept.summaryLabelsHint")}
          testId="return-accept-stat-labels"
        />
      )}
    </BoxStatCards>
  );
}
