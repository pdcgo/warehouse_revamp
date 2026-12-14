import { useTranslation } from "react-i18next";
import { Badge, Box, HStack, Icon, Text } from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";

import {
  type FinancialAccountChangeType,
  FinancialAccountProvider as P,
} from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { formatRupiahBare, formatRupiahNumber } from "../../lib/money";
import { CHANGE_TYPE_KEY, CHANGE_TYPE_PALETTE, PROVIDER_KEY } from "./vocab";

// The domain's three ways of SHOWING a fact — used by the accounts list, an account's page and the
// report, so a provider, a change type and a balance read identically on all three.

const PROVIDER_PALETTE: Record<number, string> = {
  [P.BCA]: "blue",
  [P.BNI]: "teal",
  [P.JAGO]: "yellow",
  [P.SHOPEEPAY]: "orange",
  [P.CASH]: "green",
  [P.UNKNOWN]: "gray",
  // A bank or wallet outside the list names itself in the account's name — its badge stays neutral.
  [P.OTHER_BANK]: "gray",
  [P.OTHER_WALLET]: "gray",
};

export function ProviderBadge({ provider }: { provider: P }) {
  const { t } = useTranslation();

  return (
    <Badge colorPalette={PROVIDER_PALETTE[provider] ?? "gray"} variant="subtle">
      {t(PROVIDER_KEY[provider] ?? PROVIDER_KEY[P.UNKNOWN]!)}
    </Badge>
  );
}

export function ChangeTypeBadge({ changeType }: { changeType: FinancialAccountChangeType }) {
  const { t } = useTranslation();

  return (
    <Badge colorPalette={CHANGE_TYPE_PALETTE[changeType] ?? "gray"} variant="subtle">
      {t(CHANGE_TYPE_KEY[changeType] ?? "")}
    </Badge>
  );
}

/**
 * A balance — and, BELOW ZERO, a warning beside it (below-zero-is-warned-never-refused).
 *
 * The books may go below zero: a restock paid from ShopeePay before the top-up was recorded is real,
 * and refusing it would lose it. So the screen never blocks; it says so wherever the number is shown.
 */
export function BalanceText({
  balance,
  size = "sm",
  testId,
  hint,
  bold = false,
  bare = false,
}: {
  balance: number | undefined;
  size?: "sm" | "md" | "lg" | "2xl";
  testId?: string;
  /** The figure in bold — a list's balance column, the number the row is read for. */
  bold?: boolean;
  /** The figure without its "Rp" — for a table that says the currency once (`the-rincian-says-rp-once`). */
  bare?: boolean;
  /**
   * Below zero, put the ⚠ on a line UNDER the figure with these words, instead of beside it (owner,
   * `a-balance-below-zero-says-to-check-the-bank`) — the figure stays a clean column of numbers.
   */
  hint?: string;
}) {
  const { t } = useTranslation();

  if (balance === undefined) {
    return (
      <Text fontSize={size} color="fg.muted" data-testid={testId}>
        —
      </Text>
    );
  }

  const below = balance < 0;
  const figure = bare ? formatRupiahBare(balance) : formatRupiahNumber(balance);

  // ⚠ INLINE, so a cell's `textAlign="end"` reaches it. A block-level flex row ignores text-align and sat at
  // the cell's left edge under a right-aligned heading (owner: *"angkanya juga tidak right"*).
  if (below && hint) {
    return (
      <Box display="inline-block" data-testid={testId} data-below-zero>
        <Text fontSize={size} fontWeight={bold ? "bold" : size === "sm" ? undefined : "semibold"} color="fg.error">
          {figure}
        </Text>
        <Text
          fontSize="xs"
          color="fg.error"
          whiteSpace="nowrap"
          data-testid={testId ? `${testId}-below-zero` : undefined}
        >
          <Icon as={TriangleAlert} boxSize="3" me="1" verticalAlign="-0.125em" aria-label={t("financialAccounts.belowZero")} />
          {hint}
        </Text>
      </Box>
    );
  }

  return (
    <HStack display="inline-flex" gap="1" data-testid={testId} data-below-zero={below || undefined}>
      {below && (
        <Icon
          as={TriangleAlert}
          boxSize="4"
          color="fg.error"
          aria-label={t("financialAccounts.belowZero")}
          data-testid={testId ? `${testId}-below-zero` : undefined}
        />
      )}
      <Text fontSize={size} fontWeight={bold ? "bold" : size === "sm" ? undefined : "semibold"} color={below ? "fg.error" : undefined}>
        {figure}
      </Text>
    </HStack>
  );
}

/** A row's signed change — green in, red out, with its sign spelled out. */
export function ChangeText({ change }: { change: number }) {
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";

  return (
    <Text fontSize="sm" color={change > 0 ? "fg.success" : change < 0 ? "fg.error" : "fg.muted"}>
      {sign}
      {formatRupiahNumber(Math.abs(change))}
    </Text>
  );
}
