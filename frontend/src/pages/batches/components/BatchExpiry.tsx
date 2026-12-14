import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, HStack, Icon, Span } from "@chakra-ui/react";
import { Hourglass } from "lucide-react";

import { IconHint } from "../../../components/feedback/IconHint";
import { ExpiryLeft, expiryBand, expiryLeftWords } from "../../../features/inventory/ExpiryCell";
import { formatUnixDate, formatUnixDateShort } from "../../../lib/datetime";

// A BATCH'S EXPIRY ON THE LIST (the-batch-expiry-is-an-icon-under-tiba) — the list has no Kedaluwarsa column. The ICON
// says "kedaluwarsa" where the word was, the DATE beside it; quiet while it is far off, in a badge once it needs looking
// at — amber within 30 days, red once past (the band's ROLE). No expiry draws nothing.

const TONE = { past: "error", soon: "warning" } as const;

// The hourglass — the word it stands for is its name for a screen reader.
function ExpiryIcon() {
  const { t } = useTranslation();
  return <Icon as={Hourglass} boxSize="3" role="img" aria-label={t("batches.colExpiring")} />;
}

// Quiet words, or the band's badge — a FUNCTION, not a component: IconHint's trigger hands its handlers to the element it
// wraps, so that element must be the badge itself.
function toned(unix: bigint, testId: string, children: ReactNode) {
  const band = expiryBand(unix);
  if (band === "later") {
    return (
      <HStack as="span" display="inline-flex" gap="1" fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={testId} data-band={band}>
        {children}
      </HStack>
    );
  }
  return (
    <Badge colorPalette={TONE[band]} whiteSpace="nowrap" data-testid={testId} data-band={band}>
      {children}
    </Badge>
  );
}

/**
 * A DESKTOP ROW — the icon and the day under Tiba; what it means and how long is left in Chakra's tooltip (IconHint).
 *
 *   5 Des 12:55          5 Des 12:55           5 Des 12:55
 *   ⧗ 10 Mei 2027        (⧗ 31 Des)            (⧗ 8 Des)        ← no expiry: nothing
 *   ↑ later, quiet       ↑ soon, amber          ↑ past, red
 *   hover: Kedaluwarsa 31 Des 2026 · 20 hari lagi
 *
 * `<testId>-mark` is the icon and day (its band in `data-band`), `<testId>` the day, `<testId>-hint` the tooltip.
 */
export function ExpiryMark({ unix, testId }: { unix: bigint; testId: string }) {
  const { t } = useTranslation();
  if (unix <= 0n) return null;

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
 * A PHONE'S BLOCK — the icon and how long is left, at its foot; no day (owner: *"di mobile 10 mei 2027 itu tidak usah,
 * time ago saja"*): `(⧗ 20 hari lagi)`, `(⧗ lewat 3 hari)`, `⧗ 150 hari lagi`.
 *
 * `<testId>-line` is the whole (its band in `data-band`), `<testId>-left` how long is left.
 */
export function ExpiryLine({ unix, testId }: { unix: bigint; testId: string }) {
  if (unix <= 0n) return null;

  return toned(
    unix,
    `${testId}-line`,
    <>
      <ExpiryIcon />
      <ExpiryLeft unix={unix} testId={`${testId}-left`} />
    </>,
  );
}
