import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, Progress, Span, Stack, Text } from "@chakra-ui/react";

import { SummaryCard } from "../../../features/orders/SummaryCard";
import { creditPercent, creditWarning, limitStateOf } from "../../../features/liability/CreditMeter";
import { formatRupiah, type Rupiah } from "../../../lib/money";

// A LIMIT AS A STAT CARD (owner: *"in liabiliry detail, make credit limit as stat"* — the 🔄 under
// the-team-page-links-its-payments-to-pembayaran): the loose meter under the position cards becomes a card in the same
// strip, the same shape as Posisi bersih · Piutang · Hutang (SummaryCard). One card for both sides of a limit — the one
// this team set (LimitYouSet) and the one set on it (LimitSetOnYou) — so the two never draw a limit two ways.
//
//   Batas kredit yang Anda tetapkan    Ubah ›      ← the label; a link at its end for those who may set limits
//   Rp 10.000.000                                   ← the FIGURE: the limit — or *Tanpa batas*, or a red *Dibekukan*
//   ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬░░░                            ← a thin bar, only for a real ceiling
//   Rp 8.700.000 terpakai · 87%                      ← what is used of it
//   [Mendekati batas] [Memakai ketentuan bawaan]     ← the 80% / 100% badge; the default row applies
//
// ⚠ THE THREE STATES STAY APART (CreditMeter's reason): an unlimited limit and a frozen one are words, never a bar — a
// percentage of unlimited is not a number and one of zero is a division by zero. The arithmetic is CreditMeter's
// (limitStateOf, creditWarning, creditPercent), so the card and every meter warn at the same 80%.
//
// The usage line and the badges WRAP rather than cut: the card can be a third of a narrow column (1024 beside the
// sidebar, a phone's half row), and *Rp 8.700.000 terpakai · 87%* is a figure too.
export function LimitCard({
  label,
  limit,
  debt,
  mark,
  inherited = false,
  note,
  testId,
}: {
  label: string;
  /** undefined = unlimited, 0 = frozen, n = the ceiling. */
  limit: Rupiah | undefined;
  /** What the debtor owes right now, positive — the caller flips a signed balance. */
  debt: number;
  /** The pressable word at the label row's end (a-breakdown-opens-from-rincian's place) — the creditor's *Ubah ›*. */
  mark?: ReactNode;
  /** The pair has no limit of its own and the default row applies — *Memakai ketentuan bawaan*. */
  inherited?: boolean;
  /** Who set it, for the debtor's card — kept on a phone: it is the card's own data. */
  note?: ReactNode;
  testId: string;
}) {
  const { t } = useTranslation();
  const state = limitStateOf(limit);

  const value =
    state === "unlimited" ? (
      <Span color="fg.muted">{t("terms.limitUnlimited")}</Span>
    ) : state === "frozen" ? (
      <Span color="error.fg">{t("liabilityDetail.limitFrozenShort")}</Span>
    ) : (
      formatRupiah(limit!)
    );

  const { near, over } = creditWarning(limit, debt);
  const pct = state === "capped" ? creditPercent(limit!, debt) : 0;
  const tone = over ? "error" : near ? "warning" : "brand";
  const owed = debt > 0 ? debt : 0;

  const extra = (
    <Stack gap="1" mt="1.5" data-testid={`${testId}-meter`}>
      {state === "capped" && (
        <>
          <Progress.Root value={Math.min(pct, 100)} size="xs" colorPalette={tone}>
            <Progress.Track>
              <Progress.Range />
            </Progress.Track>
          </Progress.Root>
          <Text fontSize="xs" color={over ? "error.fg" : near ? "warning.fg" : "fg.muted"}>
            {t("liabilityDetail.limitUsed", { used: formatRupiah(owed) })}
            {" · "}
            <Span fontWeight={near ? "medium" : undefined} data-testid={`${testId}-meter-pct`}>
              {pct.toFixed(0)}%
            </Span>
          </Text>
        </>
      )}
      {(near || inherited) && (
        <Flex gap="1" wrap="wrap">
          {near && (
            <Badge colorPalette={over ? "error" : "warning"} size="sm" data-testid={`${testId}-meter-warn`}>
              {over ? t("terms.warnOver") : t("terms.warnNear")}
            </Badge>
          )}
          {inherited && (
            <Badge colorPalette="gray" size="sm" data-testid={`${testId}-inherited`}>
              {t("terms.usingDefault")}
            </Badge>
          )}
        </Flex>
      )}
    </Stack>
  );

  return (
    <SummaryCard
      label={label}
      mark={mark}
      value={value}
      note={note}
      keepNote
      noteLines={2}
      extra={extra}
      testId={testId}
    />
  );
}
