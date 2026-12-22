import { Badge, Progress, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { formatRupiah, isZeroRupiah, type Rupiah, rupiahNumber } from "../../lib/money";

// The threshold at which the screen warns, from
// docs/business/balance/context_decision.md#the-threshold-warns-at-eighty-percent.
//
// It exists because the BLOCK used to be the notification: with no settlement cycle and no way to
// chase, the first person to learn a team was over its limit was customer service, mid-order, with a
// customer waiting. 80% is the point at which somebody can still do something about it.
export const WARN_AT = 0.8;

// How a limit reads. THREE states, never two — and the whole component exists to keep them apart.
//
//   absent  → UNLIMITED       this creditor has not capped this debtor
//   0       → NO CREDIT       frozen entirely: the next order is refused whatever the balance
//   n       → a real ceiling
//
// ⚠ `absent` and `0` are OPPOSITES. Rendering a missing limit as "0" would show a team with infinite
// credit as one that has been frozen, and the reverse is worse: the day somebody genuinely wants to
// freeze a team, a UI that writes 0 for "no limit" grants them unlimited credit instead. That is why
// `limit` here is `Rupiah | undefined` rather than a number with a sentinel.
export type LimitState = "unlimited" | "frozen" | "capped";

export function limitStateOf(limit: Rupiah | undefined): LimitState {
  if (limit === undefined) return "unlimited";
  if (isZeroRupiah(limit)) return "frozen";
  return "capped";
}

/**
 * HOW CLOSE TO THE CEILING — the same two comparisons the meter draws itself with, exported so a
 * caller can mark a row without re-deriving them.
 *
 * ⚠ THE ARITHMETIC LIVES HERE ONCE. A screen that wanted its own warning marker used to have to
 * re-type `debt * 10000 >= limit * WARN_AT * 10000`, and a second copy of a threshold is a threshold
 * that drifts — the meter would warn at 80% while the row beside it warned at something else.
 *
 * On the exact doubles the server stores (the-backend-never-rounds-money) — the same figures, the same comparison the
 * credit check makes; nothing is rounded first.
 */
export function creditWarning(limit: Rupiah | undefined, debtAmount: Rupiah): {
  near: boolean;
  over: boolean;
} {
  if (limitStateOf(limit) !== "capped") {
    // Unlimited has no ceiling to approach; frozen is not "near" anything — it is a refusal, and the
    // meter already says so in words.
    return { near: false, over: false };
  }

  const cap = rupiahNumber(limit!);
  const debt = rupiahNumber(debtAmount);
  const owed = debt > 0 ? debt : 0;

  return {
    near: owed >= cap * WARN_AT,
    over: owed >= cap,
  };
}

/**
 * HOW MUCH OF A REAL CEILING IS USED, in percent — the exact figures (the-backend-never-rounds-money), the ratio cut to
 * hundredths of a percent for the width of a bar and the words beside it only. The meter and the team page's limit card
 * read it here, so the two never round apart. Only for a capped limit (`limitStateOf` = "capped").
 */
export function creditPercent(limit: Rupiah, debt: Rupiah): number {
  const cap = rupiahNumber(limit);
  const debtAmount = rupiahNumber(debt);
  const owed = debtAmount > 0 ? debtAmount : 0;

  return Math.floor((owed * 10000) / cap) / 100;
}

interface CreditMeterProps {
  /** undefined = unlimited, 0 = frozen, n = the ceiling. */
  limit: Rupiah | undefined;
  /** What this debtor owes the creditor right now. Never negative here — the caller flips the sign. */
  debt: Rupiah;
  testId?: string;
  /**
   * Drop the "Near limit" / "Over limit" badge, for a caller that marks the row ITSELF (owner) — e.g.
   * a warning icon beside the creditor's name, where the name is what the eye scans.
   *
   * The BAR still changes colour, so the meter is never silent about it. Default false: everywhere
   * that shows a meter on its own keeps the badge, which is the only signal it has.
   */
  hideWarningBadge?: boolean;
  /**
   * The CREDITOR's name, when the reader is the DEBTOR (the-debtor-sees-the-limits-set-on-it). The same badge at the
   * same thresholds, worded from the side it is set ON — *"87% of the limit Toko Anggrek set"* — and a frozen limit
   * names who froze it.
   *
   * Omitted, the meter reads as the creditor's own, exactly as before: the creditor's view does not change.
   */
  setBy?: string;
}

// CreditMeter shows how much of a debtor's credit is used, and warns at 80%.
//
// ⚠ THE BAR IS ONLY DRAWN FOR A REAL CEILING. A percentage of unlimited is not a number, and a
// percentage of zero is a division by zero — so those two states are words, not a meter. A bar that
// renders "100%" for a frozen team and "0%" for an unlimited one would invert the meaning of the
// screen at a glance.
export function CreditMeter({ limit, debt, testId, hideWarningBadge, setBy }: CreditMeterProps) {
  const { t } = useTranslation();
  const state = limitStateOf(limit);

  if (state === "unlimited") {
    return (
      <Text color="fg.subtle" data-testid={testId}>
        {t("terms.limitUnlimited")}
      </Text>
    );
  }

  if (state === "frozen") {
    return (
      <Badge colorPalette="error" data-testid={testId}>
        {setBy === undefined ? t("terms.limitFrozen") : t("terms.debtorFrozen", { name: setBy })}
      </Badge>
    );
  }

  const cap = rupiahNumber(limit!);
  const debtAmount = rupiahNumber(debt);
  const owed = debtAmount > 0 ? debtAmount : 0;

  // The exact figures (the-backend-never-rounds-money); the RATIO is cut to hundredths of a percent, for the width
  // of a bar and the words beside it only (creditPercent — the limit card reads the same).
  const pct = creditPercent(limit!, debt);
  // The two thresholds come from the exported helper, so the meter and any row marking itself beside
  // it can never disagree about what "near" means.
  const { near: warning, over } = creditWarning(limit, owed);
  // The badge's words: the creditor's own ("Near limit"), or the debtor's, naming who set it. One percentage for both
  // the line above and the badge, so they cannot round apart.
  const shown = pct.toFixed(0);
  const badge =
    setBy === undefined
      ? over
        ? t("terms.warnOver")
        : t("terms.warnNear")
      : t(over ? "terms.debtorOver" : "terms.debtorNear", { pct: shown, name: setBy });

  return (
    <Stack gap="1" minW="36" data-testid={testId}>
      <Progress.Root
        value={Math.min(pct, 100)}
        size="xs"
        colorPalette={over ? "error" : warning ? "warning" : "brand"}
      >
        <Progress.Track>
          <Progress.Range />
        </Progress.Track>
      </Progress.Root>

      <Text fontSize="xs" color={over ? "error.fg" : warning ? "warning.fg" : "fg.subtle"}>
        {t("terms.usedOf", { used: formatRupiah(owed), limit: formatRupiah(cap) })}
        {" · "}
        <Text as="span" fontWeight={warning ? "medium" : undefined} data-testid={testId ? `${testId}-pct` : undefined}>
          {shown}%
        </Text>
      </Text>

      {/* The warning is a BADGE and not only a colour: a colour ramp alone is invisible to anyone
          reading this in a hurry, and this is the one signal the design has left. */}
      {warning && !hideWarningBadge && (
        <Badge
          colorPalette={over ? "error" : "warning"}
          size="sm"
          data-testid={testId ? `${testId}-warn` : undefined}
        >
          {badge}
        </Badge>
      )}
    </Stack>
  );
}
