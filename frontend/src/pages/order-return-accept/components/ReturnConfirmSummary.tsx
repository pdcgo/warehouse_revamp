import { Flex, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";

import { PcsMark } from "../../../components/badges/PcsMark";
import { useRackCodes } from "../../../features/racks/queries";
import { formatRupiahNumber } from "../../../lib/money";
import type { ReturnTotals } from "./ReturnSummary";

// WHAT ACCEPT IS ABOUT TO DO, IN FIGURES — the confirm dialog's body, as Accept Delivery's confirm says its count
// (the-confirm-says-the-count, the-return-accept-is-accept-deliverys):
//
//   Layak [2 pcs]   Dibuang [1 pcs]   Kurang [1 pcs]
//   Masuk rak  A-01-1 × 2
//   Label dicetak  [2 pcs]                          ← only with a borrowed line
//   Biaya kurir dibayar gudang  Rp 15.000           ← or: Tidak ada biaya kurir.
//   ⓘ 2 unit ditanggung Toko Melati, bukan gudang ini — …
//
// The three outcomes of a returned unit (return_decision.md): sound back on the racks at the order's cost; broken thrown
// away (a-broken-returned-unit-is-thrown-away-at-the-door); missing (a-short-return-is-missing-at-the-door). Neither door
// row is the warehouse's loss — the last sentence says whose it is. Each figure in its tone once above 0, grey at 0 — the
// line's own tones.
export function ReturnConfirmSummary({
  totals,
  charge,
  warehouseId,
  sellingTeamName,
}: {
  totals: ReturnTotals;
  /** The courier's charge typed — 0 when none. */
  charge: number;
  warehouseId: bigint;
  sellingTeamName: string;
}) {
  const { t } = useTranslation();
  const codes = useRackCodes({ warehouseId }).data ?? {};
  const lost = totals.broken + totals.missing;
  const racks = [...totals.byRack.entries()].filter(([, n]) => n > 0);
  const pcs = (n: number) => t("picking.returnAccept.pcs", { n });

  return (
    <Stack gap="3" data-testid="return-accept-confirm-summary">
      <Flex gap="4" wrap="wrap">
        <Figure label={t("picking.returnAccept.confirm.sound")} tone={totals.sound > 0 ? "success" : "gray"} testId="return-accept-confirm-sound">
          {pcs(totals.sound)}
        </Figure>
        <Figure label={t("picking.returnAccept.confirm.thrown")} tone={totals.broken > 0 ? "error" : "gray"} testId="return-accept-confirm-thrown">
          {pcs(totals.broken)}
        </Figure>
        <Figure label={t("picking.returnAccept.confirm.missing")} tone={totals.missing > 0 ? "warning" : "gray"} testId="return-accept-confirm-missing">
          {pcs(totals.missing)}
        </Figure>
      </Flex>

      {racks.length > 0 && (
        <HStack gap="2" wrap="wrap" align="baseline">
          <Text fontSize="sm">{t("picking.returnAccept.confirm.racks")}</Text>
          <Text fontSize="sm" fontWeight="bold" data-testid="return-accept-confirm-racks">
            {racks.map(([rack, n]) => `${codes[rack] ?? `#${rack}`} × ${n}`).join(" · ")}
          </Text>
        </HStack>
      )}

      {totals.labels > 0 && (
        <Figure label={t("picking.returnAccept.confirm.labels")} tone="brand" testId="return-accept-confirm-labels">
          {pcs(totals.labels)}
        </Figure>
      )}

      <HStack gap="2" wrap="wrap" data-testid="return-accept-confirm-charge">
        {charge > 0 ? (
          <>
            <Text fontSize="sm">{t("picking.returnAccept.confirm.charge")}</Text>
            <Text fontSize="sm" fontWeight="bold" whiteSpace="nowrap">
              {formatRupiahNumber(charge)}
            </Text>
          </>
        ) : (
          <Text fontSize="sm" color="fg.muted">
            {t("picking.returnAccept.confirm.noCharge")}
          </Text>
        )}
      </HStack>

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

function Figure({ label, tone, testId, children }: { label: string; tone: string; testId: string; children: string }) {
  return (
    <HStack gap="1.5">
      <Text fontSize="sm" fontWeight="bold">
        {label}
      </Text>
      <PcsMark tone={tone} testId={testId}>
        {children}
      </PcsMark>
    </HStack>
  );
}
