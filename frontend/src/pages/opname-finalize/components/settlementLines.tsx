import { useTranslation } from "react-i18next";
import { Badge, Text } from "@chakra-ui/react";

import { type OpnameFinalizeProduct, OpnamePostType } from "../../../gen/warehouse/inventory/v1/opname_pb";

const POST: Record<OpnamePostType, { key: string; color: string }> = {
  [OpnamePostType.UNSPECIFIED]: { key: "opnameSession.finalize.post.unspecified", color: "gray" },
  [OpnamePostType.BROKEN]: { key: "opnameSession.finalize.post.broken", color: "warning" },
  [OpnamePostType.LOST]: { key: "opnameSession.finalize.post.lost", color: "error" },
  [OpnamePostType.CLAIM]: { key: "opnameSession.finalize.post.claim", color: "success" },
  [OpnamePostType.MINT]: { key: "opnameSession.finalize.post.mint", color: "info" },
};

const MOVE = { key: "opnameSession.finalize.post.move", color: "gray" };

/** One thing a product posts: its kind, the batch it touches, how many, and what they are worth. */
export interface SettlementLine {
  key: string;
  kind: { key: string; color: string };
  /** *#31*, or a batch still to be made; nothing for units that only change rack. */
  batch?: string;
  /** The old loss these units were (a-surplus-claims-the-oldest-loss-first). */
  claims?: string;
  units: bigint;
  /** No price and no amount: no money (units only on the wrong rack). */
  price?: number;
  amount?: number;
}

/**
 * WHAT ONE PRODUCT POSTS, a line per kind and batch in the order it posts — broken, lost, claims, new stock — then the units
 * that only change rack. The table and a phone's card both read this.
 */
export function useSettlementLines(): (p: OpnameFinalizeProduct) => SettlementLine[] {
  const { t } = useTranslation();

  return (p) => {
    const lines = p.lines.map(
      (line, i): SettlementLine => ({
        key: `line-${i}`,
        kind: POST[line.type],
        batch: line.type === OpnamePostType.MINT ? t("opnameSession.finalize.lines.newBatch") : `#${line.batchId}`,
        claims: line.problemId > 0n ? t("opnameSession.finalize.lines.claims", { id: line.problemId.toString() }) : undefined,
        units: line.stockCount,
        price: line.priceUnit,
        amount: line.amount,
      }),
    );

    return p.movedCount > 0n ? [...lines, { key: "move", kind: MOVE, units: p.movedCount }] : lines;
  };
}

export function SettlementKind({ line }: { line: SettlementLine }) {
  const { t } = useTranslation();

  return (
    <Badge colorPalette={line.kind.color} flexShrink={0}>
      {t(line.kind.key)}
    </Badge>
  );
}

/** The batch where it has no column of its own, so it says the word: *Batch #29 · dari hilang #88*, *Batch baru*. */
export function SettlementBatch({ line, nowrap }: { line: SettlementLine; nowrap?: boolean }) {
  const { t } = useTranslation();
  if (!line.batch) return null;

  const batch = line.batch.startsWith("#") ? `${t("opnameSession.finalize.lines.batch")} ${line.batch}` : line.batch;

  return (
    <Text fontSize="xs" color="fg.muted" whiteSpace={nowrap ? "nowrap" : undefined}>
      {[batch, line.claims].filter(Boolean).join(" · ")}
    </Text>
  );
}
