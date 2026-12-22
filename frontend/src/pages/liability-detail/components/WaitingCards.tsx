import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Icon, Link, Span } from "@chakra-ui/react";
import { ChevronRight } from "lucide-react";

import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { formatRupiah } from "../../../lib/money";

/** The pair's waiting payments, both ways — the server's count and total (the position read's WAITING slice). */
export interface PairWaiting {
  mineCount: number;
  mineAmount: number;
  theirsCount: number;
  theirsAmount: number;
}

/**
 * Where a waiting card lands — Kewajiban ▸ Pembayaran on its outer tab, the *Menunggu* status tab and this team
 * (owner *"A"*, the 🔄 *the links land on Menunggu* under the-team-page-links-its-payments-to-pembayaran). Buat
 * Pembayaran on the team page lands on the first of them.
 */
export function waitingPaymentsHref(side: "mine" | "other", counterpartyId: bigint): string {
  const query = new URLSearchParams({ tab: side, status: "waiting", team: counterpartyId.toString() });

  return `/liability/payments?${query.toString()}`;
}

// THE TWO WAITING-PAYMENT CARDS (owner: *"add stat my pending payment and payment need accepted. and it link to payment
// and automatically filter by team"* — the-team-page-links-its-payments-to-pembayaran). The team page lists no payment
// any more; these say what still waits on the pair, each way, and take the reader to Pembayaran filtered by this team:
//
//   Pembayaran saya menunggu    Lihat ›      ← this team's payments to the other, not yet accepted or rejected
//   Rp 1.500.000                              ← their total, the SERVER's (never a sum of a loaded page)
//   2 pembayaran
//
//   Menunggu persetujuan Anda   Lihat ›      ← the other team's payments to this one, waiting for its accept
//
// ⚠ A CARD IS STILL NOT A CONTROL (SummaryCard): only *Lihat ›* at the end of the label row is pressed
// (a-breakdown-opens-from-rincian's place). A card at 0 stays, quiet, and links all the same.
export function WaitingCards({ waiting, counterpartyId }: { waiting: PairWaiting; counterpartyId: bigint }) {
  const { t } = useTranslation();

  const card = (side: "mine" | "other", count: number, amount: number) => {
    const id = side === "mine" ? "liability-detail-waiting-mine" : "liability-detail-waiting-theirs";

    return (
      <SummaryCard
        key={side}
        label={t(side === "mine" ? "liabilityDetail.waitingMineLabel" : "liabilityDetail.waitingTheirsLabel")}
        mark={
          <Link
            asChild
            ms="auto"
            fontSize="xs"
            fontWeight="bold"
            color="brand.fg"
            whiteSpace="nowrap"
            data-testid={`${id}-link`}
          >
            <RouterLink to={waitingPaymentsHref(side, counterpartyId)}>
              {t("liabilityDetail.waitingView")}
              <Icon as={ChevronRight} boxSize="3" />
            </RouterLink>
          </Link>
        }
        value={formatRupiah(amount)}
        line={<Span data-testid={`${id}-count`}>{t("liabilityDetail.waitingCount", { count })}</Span>}
        muted={count === 0}
        testId={id}
      />
    );
  };

  return (
    // Their own row under the pair's figures, two to it — the strip's own share rule (SummaryStrip) on every screen.
    <SummaryStrip testId="liability-detail-waiting">
      {card("mine", waiting.mineCount, waiting.mineAmount)}
      {card("other", waiting.theirsCount, waiting.theirsAmount)}
    </SummaryStrip>
  );
}
