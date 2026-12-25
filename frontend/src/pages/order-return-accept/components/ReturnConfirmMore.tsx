import type { ReactNode } from "react";
import { Badge, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";

import { useRackCodes } from "../../../features/racks/queries";
import type { BoxTotals } from "../../../features/receiving/draft";

// WHAT A RETURN'S CONFIRM SAYS UNDER THE COUNT — the count itself is the shared one (ConfirmSummary):
//
//   Masuk rak       [A-01-1 × 2] [B-02-1 × 1]
//   Label dicetak   [1 pcs]                          ← only with a borrowed line
//   ⓘ 2 unit ditanggung Toko Melati, bukan gudang ini — …
//
// Neither the broken nor the missing units are the warehouse's loss — the last sentence says whose they are
// (a-broken-returned-unit-is-thrown-away-at-the-door, a-short-return-is-missing-at-the-door).
export function ReturnConfirmMore({
  totals,
  warehouseId,
  sellingTeamName,
}: {
  totals: BoxTotals;
  warehouseId: bigint;
  sellingTeamName: string;
}) {
  const { t } = useTranslation();
  const codes = useRackCodes({ warehouseId }).data ?? {};
  const lost = Number(totals.broken + totals.missing);

  return (
    <Stack gap="3" data-testid="return-accept-confirm-more">
      {totals.byPlace.size > 0 && (
        <Row label={t("picking.returnAccept.confirm.racks")} testId="return-accept-confirm-racks">
          {[...totals.byPlace.entries()].map(([rack, n]) => (
            <Badge key={rack} colorPalette="gray">
              {codes[rack] ?? `#${rack}`} × {n.toString()}
            </Badge>
          ))}
        </Row>
      )}

      {totals.relabelled > 0n && (
        <Row label={t("picking.returnAccept.confirm.labels")} testId="return-accept-confirm-labels">
          <Badge colorPalette="primary">{t("restock.accept.pcs", { n: totals.relabelled.toString() })}</Badge>
        </Row>
      )}

      <Flex gap="2" align="flex-start" color="fg.muted" data-testid="return-accept-confirm-borne">
        <Icon as={Info} boxSize="4" mt="0.5" flexShrink={0} />
        <Text fontSize="sm">
          {lost > 0
            ? t("picking.returnAccept.borneBy", { count: lost, team: sellingTeamName })
            : t("picking.returnAccept.allSound")}
        </Text>
      </Flex>
    </Stack>
  );
}

function Row({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <Flex gap="2" align="center" wrap="wrap" data-testid={testId}>
      <Text fontSize="sm" fontWeight="bold">
        {label}
      </Text>
      {children}
    </Flex>
  );
}
