import { Children } from "react";
import type { ElementType, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Package, PackageCheck, PackageMinus, PackageOpen, PackageX } from "lucide-react";

import { SummaryCard, SummaryStrip, tallWhenOdd } from "../orders/SummaryCard";
import { useIsMobile } from "../../layouts/shell";
import { formatMarginPct } from "../orders/margin";

// WHAT A BOX IS, IN FIVE CARDS — a restock page's from what its accept recorded (features/restock/BoxStats), Accept
// Delivery's from what is being counted at the door (owner,
// terima-leads-with-the-box-stats), and Accept Return's from the parcel being counted back in (owner,
// the-return-summary-is-the-restocks-five-cards), and a return's order page
// (the-warehouse-order-page-has-a-retur-section). One shape, one set of words and one colouring, so every box reads the
// same:
//
//   [Produk 2 · 30 pcs dipesan] [Datang 29 pcs · dari 30 dipesan] [Baik 27 pcs · masuk stok] [Rusak 2 pcs] [Kurang 1 pc]
//
// Only Produk is the lead card. THE THREE OUTCOMES' FIGURES SAY WHAT THEY ARE, IN COLOUR, WHEN THERE IS ONE (owner,
// 2026-12-16, a-box-cards-figure-is-coloured-when-there-is-one): Baik green, Rusak red, Kurang amber — the figure
// alone, the card still grey — and only above 0; a 0 and the "—" of a box not counted stay plain. Until the box is counted the four after the first read "—",
// not counted yet — never the 0 the fields hold, which would say "nothing arrived" about a box nobody has opened.
//
// EVERY CARD AN ICON AND THE LARGE, HEAVIER FIGURE (owner, 2026-12-16,
// a-summary-card-carries-an-icon-and-a-bold-figure) — one family, the box
// and what happened to it: Produk Package, Datang PackageOpen, Baik PackageCheck, Rusak PackageX, Kurang PackageMinus.
//
// `percentLines` — A RESTOCK PAGE'S FOUR SAY ONLY THEIR SHARE OF WHAT WAS ORDERED (owner, 2026-12-17,
// the-restock-pages-box-cards-say-their-share): once counted, Datang / Baik / Rusak / Kurang each read *96,7% dari 30
// dipesan* under the figure — its share of Produk's *n pcs dipesan*, one decimal as the app writes a percentage
// (formatMarginPct), and what it is a share of. Off, the cards keep their words (Terima, a return).
export function BoxStatCards({
  counted,
  products,
  ordered,
  received,
  good,
  broken,
  missing,
  orderedLine,
  ofOrderedLine,
  goodLine,
  brokenLine,
  notCountedLine,
  children,
  prefix = "restock-detail",
  percentLines = false,
  shareLine,
  small = false,
}: {
  /** Anything counted yet — until then the four after the first read "—", not counted yet. */
  counted: boolean;
  products: number;
  ordered: bigint;
  received: bigint;
  good: bigint;
  broken: bigint;
  missing: bigint;
  /** Produk's line and, once counted, Datang's, where the box was SENT and not ordered — a stock transfer's. */
  orderedLine?: string;
  ofOrderedLine?: string;
  /** Once counted, what Baik's line says in place of "into stock" — a return names the racks its units go onto. */
  goodLine?: ReactNode;
  /** Once counted, a line under Rusak — a return's broken units are always thrown away. */
  brokenLine?: ReactNode;
  /**
   * While not counted, what the four say under their "—" in place of "not counted yet" — an accepted return whose count
   * is not read back says that instead (the-warehouse-order-page-has-a-retur-section).
   */
  notCountedLine?: ReactNode;
  /** Cards after the five — a page's own figure, as a return's labels to print. */
  children?: ReactNode;
  /** The test ids' prefix: `<prefix>-stats`, `<prefix>-stat-products`, … */
  prefix?: string;
  /** Once counted, the four after Produk say their share of what was ordered — *96,7% dari 30 dipesan* — in place of their words. */
  percentLines?: boolean;
  /** That share's words where the box was SENT and not ordered — a supplier's reshipping. A phone's short line names neither. */
  shareLine?: (share: string | null, ordered: number) => string;
  /** The cards small — a phone's tab (SummaryCard's `small`). */
  small?: boolean;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  // A counted figure, or the dash that says the box is not open yet.
  const counts = (n: bigint) => (counted ? t("restock.detail.stat.pcs", { count: Number(n) }) : "—");
  const notYet = counted ? undefined : (notCountedLine ?? t("restock.detail.notCounted"));
  // A figure's tone only when there is something to say: counted, and more than none.
  const toneIf = <T extends string>(n: bigint, tone: T): T | undefined => (counted && n > 0n ? tone : undefined);
  // A counted figure's share of what was ordered — or the line the card says otherwise.
  // On a phone two cards share the row, so the line is short — *96,7% dari 30* — or it is cut mid-word; the Produk card
  // right over it says the 30 are what was ordered.
  const shareOr = (n: bigint, otherwise: ReactNode): ReactNode => {
    if (!counted || !percentLines || ordered <= 0n) return otherwise;
    const share = formatMarginPct((Number(n) * 100) / Number(ordered));

    return isMobile
      ? t("restock.detail.stat.shareOfOrderedShort", { share, ordered: Number(ordered) })
      : (shareLine?.(share, Number(ordered)) ?? t("restock.detail.stat.shareOfOrdered", { share, count: Number(ordered) }));
  };

  // The five, and the page's own after them.
  const count = 5 + Children.toArray(children).length;

  return (
    <SummaryStrip testId={`${prefix}-stats`}>
      <SummaryCard
        emphasis
        large
        small={small}
        icon={Package}
        tall={tallWhenOdd(count, isMobile)}
        label={t("restock.detail.stat.products")}
        value={products.toString()}
        line={orderedLine ?? t("restock.detail.stat.ordered", { count: Number(ordered) })}
        testId={`${prefix}-stat-products`}
      />
      <SummaryCard
        large
        small={small}
        icon={PackageOpen}
        label={t("restock.detail.received")}
        value={counts(received)}
        line={shareOr(received, counted ? (ofOrderedLine ?? t("restock.detail.stat.ofOrdered", { count: Number(ordered) })) : notYet)}
        testId={`${prefix}-stat-received`}
      />
      <SummaryCard
        large
        small={small}
        icon={PackageCheck}
        label={t("restock.detail.good")}
        value={counts(good)}
        valueTone={toneIf(good, "success")}
        line={shareOr(good, counted ? (goodLine ?? t("restock.detail.stat.intoStock")) : notYet)}
        testId={`${prefix}-stat-good`}
      />
      <SummaryCard
        large
        small={small}
        icon={PackageX}
        label={t("restock.problem.broken")}
        value={counts(broken)}
        valueTone={toneIf(broken, "error")}
        line={shareOr(broken, counted ? brokenLine : notYet)}
        testId={`${prefix}-stat-broken`}
      />
      <SummaryCard
        large
        small={small}
        icon={PackageMinus}
        label={t("restock.problem.missing")}
        value={counts(missing)}
        valueTone={toneIf(missing, "warning")}
        line={shareOr(missing, notYet)}
        testId={`${prefix}-stat-missing`}
      />
      {children}
    </SummaryStrip>
  );
}

/**
 * One more card in the same strip, a pcs figure in the same words — for a page's own figure after the five. Its icon is
 * required: a strip whose cards all carry one reads uneven with one bare (a-summary-card-carries-an-icon-and-a-bold-figure).
 */
export function BoxStatCard({
  label,
  icon,
  count,
  line,
  testId,
}: {
  label: string;
  icon: ElementType;
  count: number;
  line?: ReactNode;
  testId: string;
}) {
  const { t } = useTranslation();
  return <SummaryCard large icon={icon} label={label} value={t("restock.detail.stat.pcs", { count })} line={line} testId={testId} />;
}
