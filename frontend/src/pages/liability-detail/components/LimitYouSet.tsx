import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Icon, Link } from "@chakra-ui/react";
import { ChevronRight } from "lucide-react";

import { useLiabilityTerms } from "../../../features/liability/queries";
import type { LiabilityTerms } from "../../../gen/warehouse/liability/v1/liability_pb";
import { LimitCard } from "./LimitCard";

// Every terms row this creditor has is a handful — one large page holds the pair's row and the default.
const TERMS_PAGE = 200;

/** What the creditor's limit card needs — read before the strip is drawn, so the strip knows how many cards it has. */
export interface LimitYouSetRead {
  /** The card shows: the counterparty owes this team, or a limit applies to it. */
  shows: boolean;
  /** The pair's own row, else the default (`counterparty_id = 0`) it inherits. */
  effective: LiabilityTerms | undefined;
  /** No row of its own — the default applies (*Memakai ketentuan bawaan*). */
  inherited: boolean;
}

// THE LIMIT YOU SET ON THIS TEAM — read off the pair's own row or the default one, as the Terms tab read it before the
// limits moved to Batas & Ketentuan (owner B, liability-is-its-own-menu-of-three: *"keeps … its limit meter, so
// credit_limit.md's limit shown on the team still holds"*). It shows when the team owes this one or a limit applies to
// it; a pair with neither has nothing to measure. Nothing while the terms load: the card never shows a guess.
export function useLimitYouSet(teamId: bigint | undefined, counterpartyId: bigint, debt: number): LimitYouSetRead {
  const termsQuery = useLiabilityTerms({ teamId, page: 1, pageSize: TERMS_PAGE });

  return useMemo(() => {
    const all = termsQuery.data?.terms ?? [];
    const own = all.find((x) => x.counterpartyId === counterpartyId);
    // ⚠ 0n IS A REAL ROW — the default every team without their own inherits.
    const fallback = all.find((x) => x.counterpartyId === 0n);
    const effective = own ?? fallback;

    return {
      shows: !termsQuery.isPending && (debt > 0 || effective !== undefined),
      effective,
      inherited: own === undefined && fallback !== undefined,
    };
  }, [termsQuery.data, termsQuery.isPending, counterpartyId, debt]);
}

export interface LimitYouSetProps {
  read: LimitYouSetRead;
  /** What the counterparty owes this team right now, positive — the page flips its signed balance. */
  debt: number;
  /** The reader may set limits — the card's label row then links to Batas & Ketentuan, where they are set. */
  mayEdit: boolean;
}

// THE CREDITOR'S LIMIT CARD (the 🔄 *the credit limit is a stat card* under
// the-team-page-links-its-payments-to-pembayaran) — the twin of LimitSetOnYou: the figure the limit, the thin bar and
// what is used of it, the 80% / 100% badge, *Memakai ketentuan bawaan* when the default applies, and — for those who
// may set limits — *Ubah ›* at the label row's end, to where it is set now. Nothing is edited here.
export function LimitYouSet({ read, debt, mayEdit }: LimitYouSetProps) {
  const { t } = useTranslation();

  // The word and a chevron at the label row's end — the card's only pressable thing (a-breakdown-opens-from-rincian's
  // place), as the meter's *Ubah di Batas & Ketentuan →* was its only one.
  const mark = mayEdit ? (
    <Link
      asChild
      ms="auto"
      fontSize="xs"
      fontWeight="bold"
      color="brand.fg"
      whiteSpace="nowrap"
      aria-label={t("liabilityDetail.limitYouSetLink")}
      data-testid="limit-you-set-link"
    >
      <RouterLink to="/liability/limits">
        {t("liabilityDetail.limitChange")}
        <Icon as={ChevronRight} boxSize="3" />
      </RouterLink>
    </Link>
  ) : undefined;

  return (
    <LimitCard
      label={t("liabilityDetail.limitYouSetLabel")}
      limit={read.effective?.creditLimit}
      debt={debt}
      mark={mark}
      inherited={read.inherited}
      testId="limit-you-set"
    />
  );
}
