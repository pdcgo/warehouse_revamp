import { useState } from "react";
import type { ReactNode } from "react";
import { Badge, Box, Flex, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Package, ReceiptText } from "lucide-react";

import { useIsMobile } from "../../layouts/shell";
import { formatRupiahCompact } from "../../lib/money";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "./SummaryCard";
import type { OrderSummaryRow } from "./stat";
import { summaryMarginPct } from "./stat";
import { SummaryDialog, WHOLE_CARD } from "./SummaryDialog";
import { CostUnknownNote, measureRaw, MEASURES, measureText, pctText } from "./summaryMeasures";
import type { Measure } from "./summaryMeasures";

// THE SUMMARY ABOVE THE ORDER LIST — two strips, one per kind of tab (owner, 2026-09-30).
//
//   ALL STATUS   a card per pile: the total, then one per status — how many orders, their pieces and
//                what they are worth
//   A STATUS     that status's figures as cards: Tx, items, UPT, value, ATV, purchase value, margin
//
// ⚠ THIS REVERSES "NOTHING APPEARS OR DISAPPEARS WHEN THE TAB CHANGES" (owner: *"statistik untuk setiap
// status cuma ada di all status … kalau sudah masuk ke filter status … tampilkan statistiknya dengan
// nilai tx item dsb, jadi yang bawahnya bisa dihilangkan"*). The per-status breakdown answers "how do the
// piles compare", which only the All tab asks; once one status is chosen, the other eight cards were
// noise and the figures that mattered sat on a small line underneath. That line is gone — on a status
// tab its measures ARE the cards.
//
// A CARD OPENS ITS SEVEN FIGURES, LINE BY LINE (SummaryDialog, owner). A card that is several statuses — the total, and
// Proses Gudang — carries them there as pills, so one dialog reads any of them. On a status tab there is nothing to open.
//
// ⚠ IT SITS BELOW THE STATUS FILTER AND CONTROLS NOTHING (owner). No card navigates, filters or
// selects — the tab strip above is how a status is chosen, and this is what the choice looks like.
//
// ⚠ AND NO CARD IS HIGHLIGHTED (owner). Every card draws identically.
//
// ⚠ IT IS NOT A PROFIT STRIP. The furthest it goes is GROSS MARGIN — the goods minus what the goods
// cost. The warehouse fee, the courier and everything the marketplace deducts are all outside it,
// and the ones that only arrive weeks later belong to a report on a different clock, not to a work
// queue somebody is standing in front of right now.

export interface OrderSummaryProps {
  /** One row per status, in the order they should read — the caller passes the tab order. */
  rows: OrderSummaryRow[];
  /**
   * The chosen status. Omitted (or unknown) means All — the strip of piles; a known key means
   * that pile's own figures, as cards.
   *
   * ⚠ A ROW KEY, NOT A PROTO STATUS. This strip is drawn over the SCREEN's vocabulary — the owner's
   * eight stages, not the contract's six enum values — so it never learns either set by name.
   */
  selectedKey?: string;
  /** The summed row, drawn as the first card. */
  total: OrderSummaryRow;
  /**
   * The badge that names one row. Supplied by the caller because naming and colouring a pile is the
   * SCREEN's vocabulary, and `features/` must not grow a second table of order-status colours to do
   * it. The total gets a plain label instead and never reaches this.
   */
  badge: (row: OrderSummaryRow) => ReactNode;
  /** A row's name, on the dialog's pills. Omitted, a card opens its own figures with no pills. */
  nameOf?: (row: OrderSummaryRow) => string;
  /** The statuses a card adds up — Proses Gudang's five. Nothing for a card that is one status. */
  underOf?: (row: OrderSummaryRow) => OrderSummaryRow[] | undefined;
  /**
   * Build-status marks, above the figures.
   *
   * A slot rather than a prop the component understands: which figures are wired is a fact about the
   * SCREEN, not about this strip, and `features/` must not import a page's pending registry to find
   * it out. The caller passes badges; this only decides where they sit.
   */
  marks?: ReactNode;
}

// One measure's card: its name and icon, the figure — copied as the bare number, as in the dialog — and on the line under it
// what it is, the margin's percentage there.
function useMeasureCard() {
  const { t } = useTranslation();

  return (measure: Measure, row: OrderSummaryRow) => {
    const pct = measure.key === "margin" ? pctText(summaryMarginPct(row)) : null;

    return {
      label: t(`orders.summary.${measure.key}`),
      icon: measure.icon,
      value: measureText(measure, row),
      copy: measureRaw(measure, row) ?? undefined,
      line: pct === null ? t(`orders.summary.about.${measure.key}`) : t("orders.summary.about.marginPct", { pct }),
    };
  };
}

export function OrderSummary({ rows, selectedKey, total, marks, badge, nameOf, underOf }: OrderSummaryProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const cardOf = useMeasureCard();
  // The pile whose figures are open. Its key, never its row: the figures follow the filters while it is open.
  const [openKey, setOpenKey] = useState(total.key);
  const [pick, setPick] = useState(WHOLE_CARD);
  const [open, setOpen] = useState(false);
  const show = (row: OrderSummaryRow) => () => {
    setOpenKey(row.key);
    setPick(WHOLE_CARD);
    setOpen(true);
  };

  // An unknown key and no key at all are the same state — All.
  const selected = [...rows, ...rows.flatMap((row) => underOf?.(row) ?? [])].find((row) => row.key === selectedKey);
  const opened = rows.find((row) => row.key === openKey);
  const inside = opened ? (underOf?.(opened) ?? []) : rows;

  return (
    <Box data-testid="order-summary" data-pile={selected?.key ?? "total"} minW="0" maxW="full">
      {marks && (
        // Right-aligned, above the figures — out of the reading path of the numbers themselves.
        <Flex gap="2" align="center" justify="flex-end" mb="2" data-testid="order-summary-marks">
          {marks}
        </Flex>
      )}

      {selected ? (
        // ONE STATUS: its figures, each a card. Which status is said by the tab directly above.
        <SummaryStrip testId="order-summary-measures">
          {MEASURES.map((measure, at) => (
            <SummaryCard
              key={measure.key}
              {...cardOf(measure, selected)}
              // An odd strip on a phone: the first stands over two rows, so no card is left alone in half a row.
              tall={at === 0 ? tallWhenOdd(MEASURES.length, isMobile) : undefined}
              testId={`order-summary-measure-${measure.key}`}
            />
          ))}
        </SummaryStrip>
      ) : (
        // ALL STATUS: the piles side by side. The total is a card like the others, in the position the
        // All tab has above.
        <SummaryStrip testId="order-summary-piles">
          <PileCard row={total} label={t("orders.summary.total")} testId="order-summary-total" onOpen={show(total)} tall={tallWhenOdd(rows.length + 1, isMobile)} />

          {rows.map((row) => (
            <PileCard key={row.key} row={row} badge={badge(row)} onOpen={show(row)} />
          ))}
        </SummaryStrip>
      )}

      {/* Only under a margin: the piles show none, their dialog says it under its own. */}
      {selected && <CostUnknownNote row={selected} />}

      <SummaryDialog
        row={opened ?? total}
        badge={opened ? badge(opened) : <Badge colorPalette="gray">{t("orders.summary.total")}</Badge>}
        options={nameOf && inside.map((row) => ({ row, label: nameOf(row) }))}
        pick={pick}
        onPick={setPick}
        open={open && !selected}
        onOpenChange={setOpen}
      />
    </Box>
  );
}

// One pile, at a glance: how many orders, then how many pieces and what they are worth, each behind the icon its line has
// in the dialog the card opens (owner).
//
// The value is SHORT here — "Rp 1,6jt" — so it stands beside the pieces; to the rupiah it is one click away.
//
// ⚠ IT OPENS ITS FIGURES AND NOTHING ELSE (owner). It does not navigate, filter or select: the status tab above
// the strip already does that, and a second control for one job is what this deliberately is not.
function PileCard({
  row,
  label,
  badge,
  onOpen,
  tall,
  testId = `order-summary-row-${row.key}`,
}: {
  row: OrderSummaryRow;
  /** Given instead of a badge — the total is not a status. */
  label?: string;
  badge?: ReactNode;
  onOpen: () => void;
  /** The total on a phone's odd strip — see SummaryCard. */
  tall?: "left";
  /** The total carries its own id: its `status` is UNSPECIFIED, which is not a status to name. */
  testId?: string;
}) {
  const { t } = useTranslation();
  const pile = { label, badge, onOpen, tall, testId };

  if (!row.onTheWire) return <SummaryCard {...pile} muted value="—" line={t("orders.summary.notOnTheWire")} />;

  const facts = [
    { id: "items", name: t("orders.summary.items"), icon: Package, text: row.itemCount?.toLocaleString("id-ID") ?? "—" },
    { id: "worth", name: t("orders.summary.value"), icon: ReceiptText, text: formatRupiahCompact(row.value) },
  ];

  return (
    <SummaryCard
      {...pile}
      value={row.count.toLocaleString("id-ID")}
      unit={t("orders.summary.cardUnit")}
      extra={
        // Large figures take a second line rather than losing their end.
        <Flex columnGap="2.5" wrap="wrap" mt="0.5" fontSize="xs" color="fg.muted">
          {facts.map((fact) => (
            <Flex key={fact.id} align="center" gap="1" whiteSpace="nowrap" data-testid={`${testId}-${fact.id}`}>
              <Icon as={fact.icon} boxSize="3.5" color="fg.subtle" role="img" aria-label={fact.name} />
              {fact.text}
            </Flex>
          ))}
        </Flex>
      }
    />
  );
}
