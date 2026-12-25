import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Icon, Span } from "@chakra-ui/react";
import { Hourglass } from "lucide-react";

import { IconHint } from "../../components/feedback/IconHint";
import { ExpiryLeft, expiryBand, expiryLeftWords } from "./ExpiryCell";
import { formatUnixDate, formatUnixDateShort } from "../../lib/datetime";

// A BATCH'S EXPIRY ON THE LIST (the-batch-expiry-is-an-icon-under-tiba) — the list has no Kedaluwarsa column. The ICON
// says "kedaluwarsa" where the word was, the DATE beside it. ALWAYS A BADGE, its colour the band's ROLE — grey while it is
// far off, amber within 30 days, red once past; a batch that never expires says so in a grey one.

const TONE = { past: "error", soon: "warning", later: "gray" } as const;

// The hourglass — the word it stands for is its name for a screen reader.
function ExpiryIcon() {
  const { t } = useTranslation();
  return <Icon as={Hourglass} boxSize="3" role="img" aria-label={t("batches.colExpiring")} />;
}

// The band's badge — a FUNCTION, not a component: IconHint's trigger hands its handlers to the element it wraps, so that
// element must be the badge itself.
function toned(unix: bigint, testId: string, children: ReactNode) {
  const band = expiryBand(unix);
  return (
    <Badge colorPalette={TONE[band]} whiteSpace="nowrap" data-testid={testId} data-band={band}>
      {children}
    </Badge>
  );
}

// It never expires — the same badge, no day and no time left.
function NoExpiry({ testId }: { testId: string }) {
  const { t } = useTranslation();

  return (
    <Badge colorPalette="gray" whiteSpace="nowrap" data-testid={testId} data-band="none">
      <Icon as={Hourglass} boxSize="3" aria-hidden />
      {t("batches.expiryNone")}
    </Badge>
  );
}

/**
 * A DESKTOP ROW — the icon and the day under Tiba; what it means and how long is left in Chakra's tooltip (IconHint).
 *
 *   5 Des 12:55          5 Des 12:55           5 Des 12:55       5 Des 12:55
 *   (⧗ 10 Mei 2027)      (⧗ 31 Des)            (⧗ 8 Des)         (⧗ Tanpa kedaluwarsa)
 *   ↑ later, grey        ↑ soon, amber          ↑ past, red
 *   hover: Kedaluwarsa 31 Des 2026 · 20 hari lagi
 *
 * `<testId>-mark` is the icon and day (its band in `data-band`), `<testId>` the day, `<testId>-hint` the tooltip.
 */
export function ExpiryMark({ unix, testId }: { unix: bigint; testId: string }) {
  const { t } = useTranslation();
  if (unix <= 0n) return <NoExpiry testId={`${testId}-mark`} />;

  const hint = `${t("batches.colExpiring")} ${formatUnixDate(unix)} · ${expiryLeftWords(t, unix)}`;
  return (
    <IconHint hint={hint} testId={`${testId}-hint`}>
      {toned(
        unix,
        `${testId}-mark`,
        <>
          <ExpiryIcon />
          <Span data-testid={testId}>{formatUnixDateShort(unix)}</Span>
        </>,
      )}
    </IconHint>
  );
}

/**
 * A PHONE'S BLOCK — the icon and how long is left, no day (a-phone-batch-block-is-short): `(⧗ 20 hari lagi)`,
 * `(⧗ lewat 3 hari)`, `(⧗ Tanpa kedaluwarsa)`.
 *
 * `<testId>-line` is the whole (its band in `data-band`), `<testId>-left` how long is left.
 */
export function ExpiryLine({ unix, testId }: { unix: bigint; testId: string }) {
  if (unix <= 0n) return <NoExpiry testId={`${testId}-line`} />;

  return toned(
    unix,
    `${testId}-line`,
    <>
      <ExpiryIcon />
      <ExpiryLeft unix={unix} testId={`${testId}-left`} />
    </>,
  );
}
