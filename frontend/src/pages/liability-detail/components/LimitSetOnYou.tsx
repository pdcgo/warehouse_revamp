import { useTranslation } from "react-i18next";
import { Text } from "@chakra-ui/react";

import { useLiabilityCredit } from "../../../features/liability/queries";
import { SummaryCard } from "../../../features/orders/SummaryCard";
import { LimitCard } from "./LimitCard";

/** What the debtor's limit card needs — read before the strip is drawn, so the strip knows how many cards it has. */
export interface LimitSetOnYouRead {
  /** The card shows: this team owes the counterparty, or the counterparty set a limit on it — or the read failed. */
  shows: boolean;
  failed: boolean;
  limit: number | undefined;
  debt: number;
}

// THE LIMIT THE COUNTERPARTY SET ON YOU (the-debtor-sees-the-limits-set-on-it) — one LiabilityCreditByIds read, the same
// reading the order create's credit check makes.
//
// ⚠ IT SHOWS ONLY WHEN THIS TEAM IS THE DEBTOR ON THE PAIR — when it owes the counterparty, or the counterparty has
// set a limit on it. Otherwise nothing, so the creditor's page is unchanged by it. A failed read SHOWS (said, not
// hidden): it could be hiding a limit that is about to stop an order.
export function useLimitSetOnYou(teamId: bigint | undefined, creditorId: bigint): LimitSetOnYouRead {
  const query = useLiabilityCredit(teamId, [creditorId]);
  const credit = query.data?.get(creditorId.toString());

  if (query.isError) {
    return { shows: true, failed: true, limit: undefined, debt: 0 };
  }

  return {
    shows: !!credit && !(credit.debt === 0 && credit.creditLimit === undefined),
    failed: false,
    limit: credit?.creditLimit,
    debt: credit?.debt ?? 0,
  };
}

// THE DEBTOR'S LIMIT CARD (the 🔄 *the credit limit is a stat card* under the-team-page-links-its-payments-to-pembayaran
// — *"the debtor's twin … becomes a card the same way, worded from its side, no link"*): the limit the counterparty set
// on this team, what this team already carries against it, and the same 80% badge the creditor sees. Its note names
// who set it — only they can change it, so there is nothing to edit here (terms-are-team-scoped-root-is-global).
export function LimitSetOnYou({ read, creditorName }: { read: LimitSetOnYouRead; creditorName: string }) {
  const { t } = useTranslation();

  if (read.failed) {
    return (
      <SummaryCard
        label={t("liabilityDetail.limitOnYouLabel")}
        value={<Text as="span" color="fg.subtle">—</Text>}
        note={
          <Text as="span" color="error.fg" data-testid="limit-on-you-error">
            {t("liabilityDetail.limitOnYouError", { name: creditorName })}
          </Text>
        }
        keepNote
        noteLines={2}
        testId="limit-on-you"
      />
    );
  }

  return (
    <LimitCard
      label={t("liabilityDetail.limitOnYouLabel")}
      limit={read.limit}
      debt={read.debt}
      note={t("liabilityDetail.limitOnYouHint", { name: creditorName })}
      testId="limit-on-you"
    />
  );
}
