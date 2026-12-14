import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Flex, Icon, Link, SimpleGrid, Stat } from "@chakra-ui/react";
import { ArrowRight } from "lucide-react";

import { CreditMeter } from "../../../features/liability/CreditMeter";
import { useLiabilityTerms } from "../../../features/liability/queries";

// Every terms row this creditor has is a handful — one large page holds the pair's row and the default.
const TERMS_PAGE = 200;

export interface LimitYouSetProps {
  /** The team reading the page — the CREDITOR here. */
  teamId: bigint;
  /** The counterparty — the DEBTOR the limit is set on. */
  counterpartyId: bigint;
  /** What the counterparty owes this team right now, positive — the page flips its signed balance. */
  debt: number;
  /** The reader may set limits — the line then links to Batas & Ketentuan, where they are set. */
  mayEdit: boolean;
}

// THE LIMIT YOU SET ON THIS TEAM — the limit meter that stays on the team page now that its Limit changes and Terms tabs
// moved to Batas & Ketentuan (owner B, liability-is-its-own-menu-of-three: *"keeps … its limit meter, so credit_limit.md's
// limit shown on the team still holds"*; the prototype accepted). The creditor's twin of LimitSetOnYou: the same meter and
// the same 80% badge the Terms tab drew, read off the pair's own row or the default one (*Memakai bawaan*), and — for
// those who may set limits — a link to where it is set now. Nothing is edited here.
//
// It shows when the team owes this one or a limit applies to it; a pair with neither has nothing to measure.
export function LimitYouSet({ teamId, counterpartyId, debt, mayEdit }: LimitYouSetProps) {
  const { t } = useTranslation();
  const termsQuery = useLiabilityTerms({ teamId, page: 1, pageSize: TERMS_PAGE });

  const { own, fallback } = useMemo(() => {
    const all = termsQuery.data?.terms ?? [];

    return {
      own: all.find((x) => x.counterpartyId === counterpartyId),
      // ⚠ 0n IS A REAL ROW — the default every team without their own inherits.
      fallback: all.find((x) => x.counterpartyId === 0n),
    };
  }, [termsQuery.data, counterpartyId]);

  const effective = own ?? fallback;
  if (termsQuery.isPending || (debt <= 0 && effective === undefined)) {
    return null;
  }

  return (
    <SimpleGrid columns={{ base: 1, md: 3 }} gap="card">
      <Stat.Root data-testid="limit-you-set">
        <Stat.Label>
          <Flex align="center" gap="2" wrap="wrap">
            {t("liabilityDetail.limitYouSetLabel")}
            {own === undefined && fallback !== undefined && (
              <Badge colorPalette="gray" size="sm" data-testid="limit-you-set-inherited">
                {t("terms.usingDefault")}
              </Badge>
            )}
          </Flex>
        </Stat.Label>
        <CreditMeter limit={effective?.creditLimit} debt={debt} testId="limit-you-set-meter" />
        {mayEdit && (
          <Stat.HelpText>
            <Link asChild fontSize="xs" color="fg.muted" data-testid="limit-you-set-link">
              <RouterLink to="/liability/limits">
                {t("liabilityDetail.limitYouSetLink")}
                <Icon as={ArrowRight} boxSize="3" />
              </RouterLink>
            </Link>
          </Stat.HelpText>
        )}
      </Stat.Root>
    </SimpleGrid>
  );
}
