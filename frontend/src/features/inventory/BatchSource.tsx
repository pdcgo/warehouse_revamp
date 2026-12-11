import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Icon, Link, Text } from "@chakra-ui/react";
import { Truck, Undo2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { StockBatch } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { BatchOrigin } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { fromHere } from "../../lib/cameFrom";

export const description =
  "Where a batch came from, as a way there — \"Restok #503\" opens that restock's page (no resi: the restock carries it); a return's \"Retur · order #106\" opens that order's warehouse page, where the return was accepted. A click on it never reaches the row it sits in. `asBadge` draws it as a badge — the batch list's: a restock blue with a truck, a return purple with the undo arrow.";

// WHERE A BATCH CAME FROM, AS A WAY THERE (owner: *"batch restoknya tidak resi, tapi bisa redirect ke detailnya, retur
// juga"*, a-batch-opens-where-it-came-from) — the Batch list's row and block, and a batch's page.
//
//   Restok #503            a link to /inbound/restock/503, carrying where it was opened, so Back returns here
//   Retur · order #106     a link to /outbound/warehouse-orders/106/detail — the order whose return minted the batch, on the
//                          warehouse's page of it, where the return was accepted (a-returns-batch-opens-its-order; the
//                          bare /outbound/warehouse-orders/106 is the pick page since the-pick-page-takes-any-number-of-orders);
//                          the batch read names the order (StockBatch.return_order_id, one read of the order side per page)
//   Retur                  a return no order names yet (its stock went in, the order's move has not landed): plain text
//
// No resi: it is the restock's, one click away on its page, and on a batch's row it was a third fact in a two-line cell.
// The click stops at the link, so the row under it — which opens the batch — does not fire too.
// The same words everywhere — *Restok #503* — since a batch's page now reads it under Info's own *Dari* label
// (a-batch-page-is-one-page-of-sections); its *Dari Restok #503* prefix went with the heading line it sat in.
//
// AS A BADGE (owner: *"batch tx di bawah id jadi badge"*, the-batch-source-is-a-badge) — the batch list's row and block:
// the same words and the same way there, in a badge whose colour and icon say which kind. CATEGORICAL colour — it tells a
// restock from a return, it says nothing good or bad — so a hue, not a status role; a hue the row's other badges do not
// use (Tersedia green, Habis red, the expiry amber).
//
//   (🚚 Restok #503)          blue    — opens the restock
//   (↶ Retur · order #106)    purple  — opens the order's warehouse page
//   (↶ Retur)                 purple  — a return no order names yet: opens nothing
export function BatchSource({ batch, testId, asBadge = false }: { batch: StockBatch; testId?: string; asBadge?: boolean }) {
  const { t } = useTranslation();

  if (batch.origin === BatchOrigin.RETURN) {
    if (batch.returnOrderId === 0n) {
      return asBadge ? (
        <SourceBadge kind="return" label={t("batches.fromReturn")} testId={testId} />
      ) : (
        <Text as="span" data-testid={testId}>
          {t("batches.fromReturn")}
        </Text>
      );
    }

    const orderId = batch.returnOrderId.toString();

    return (
      <SourceLink
        to={`/outbound/warehouse-orders/${orderId}/detail`}
        label={t("batches.fromReturnOrder", { id: orderId })}
        testId={testId}
        orderId={orderId}
        badge={asBadge ? "return" : undefined}
      />
    );
  }

  // A batch from anything else with no restock number (a transfer in, a count) has nothing to open.
  if (batch.deliveryId === 0n) {
    return (
      <Text as="span" data-testid={testId}>
        —
      </Text>
    );
  }

  const id = batch.deliveryId.toString();

  return (
    <SourceLink
      to={`/inbound/restock/${id}`}
      label={t("batches.fromRestock", { id })}
      testId={testId}
      badge={asBadge ? "restock" : undefined}
    />
  );
}

type SourceKind = "restock" | "return";

// The ONE colour and icon per kind.
const KIND: Record<SourceKind, { color: string; icon: LucideIcon }> = {
  restock: { color: "blue", icon: Truck },
  return: { color: "purple", icon: Undo2 },
};

// The badge itself — a button when it opens something, its tone a step stronger under the pointer.
function SourceBadge({
  kind,
  label,
  testId,
  orderId,
  onOpen,
}: {
  kind: SourceKind;
  label: string;
  testId?: string;
  orderId?: string;
  onOpen?: (e: MouseEvent) => void;
}) {
  const { color, icon } = KIND[kind];
  const opens = onOpen !== undefined;

  return (
    <Badge
      as={opens ? "button" : undefined}
      colorPalette={color}
      whiteSpace="nowrap"
      cursor={opens ? "pointer" : undefined}
      _hover={opens ? { bg: "colorPalette.muted" } : undefined}
      onClick={onOpen}
      data-testid={testId}
      data-kind={kind}
      data-order-id={orderId}
    >
      <Icon as={icon} boxSize="3" />
      {label}
    </Badge>
  );
}

// One way there, the same for a restock and a return: it carries where it was opened (so Back returns here) and stops
// at the link, so the row under it — which opens the batch — does not fire too.
function SourceLink({
  to,
  label,
  testId,
  orderId,
  badge,
}: {
  to: string;
  label: string;
  testId?: string;
  orderId?: string;
  /** Drawn as the kind's badge (the batch list) rather than a link. */
  badge?: SourceKind;
}) {
  const navigate = useNavigate();
  const location = useLocation();

  if (badge) {
    return (
      <SourceBadge
        kind={badge}
        label={label}
        testId={testId}
        orderId={orderId}
        onOpen={(e) => {
          e.stopPropagation();
          navigate(to, { state: fromHere(location) });
        }}
      />
    );
  }

  return (
    <Link
      color="brand.fg"
      whiteSpace="nowrap"
      onClick={(e) => {
        e.stopPropagation();
        navigate(to, { state: fromHere(location) });
      }}
      data-testid={testId}
      data-order-id={orderId}
    >
      {label}
    </Link>
  );
}
