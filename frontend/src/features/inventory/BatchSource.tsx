import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Button, Flex, HStack, Icon, Link, Span, Stack, Text } from "@chakra-ui/react";
import { ChevronRight, Truck, Undo2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { SearchMark } from "../../components/chrome/SearchMark";
import type { StockBatch } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { BatchOrigin } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { isFoundIn } from "../../lib/searchHit";

export const description =
  "Where a batch came from, as a way there: a restock opens its page (no resi: the restock carries it); a return opens its order's warehouse page, where the return was accepted. A click on it never reaches the row it sits in. A phone's card draws it as ONE BADGE — a restock blue with a truck, a return purple with the undo arrow; a table's cell as the record's name over what kind it is; a batch's own page as the pill under its title.";

// WHERE A BATCH CAME FROM, AS A WAY THERE (a-batch-opens-where-it-came-from, the-batch-source-is-a-badge) — here as a phone
// card's badge; `BatchSourceCell` is a table's cell and `BatchSourcePill` the pill under a batch page's title.
//
//   (🚚 Restok #503)          blue    — opens the restock, carrying where it was opened, so Back returns here
//   (↶ Retur · order #106)    purple  — opens /warehouse-orders/106/detail: the order whose return minted the batch, on the
//                                       warehouse's page of it (a-returns-batch-opens-its-order)
//   (↶ Retur)                 purple  — a return no order names yet (its stock went in, the order's move has not landed):
//                                       opens nothing
//
// CATEGORICAL colour — it tells a restock from a return, it says nothing good or bad — so a hue, not a status role; a hue
// the row's other badges do not use (Tersedia green, Habis red, the expiry amber). No resi: it is the restock's, one click
// away on its page. The click stops at the badge, so the row under it — which opens the batch — does not fire too.
export function BatchSource({
  batch,
  testId,
  term,
}: {
  batch: StockBatch;
  testId?: string;
  /**
   * The list's search term. A restock's number is found by any part of it, so that part is marked yellow; a row found by
   * the restock's resi — which no row draws — says the resi beside the number, only then.
   */
  term?: string;
}) {
  const { t } = useTranslation();

  if (batch.origin === BatchOrigin.RETURN) {
    if (batch.returnOrderId === 0n) return <SourceBadge kind="return" label={t("batches.fromReturn")} testId={testId} />;

    const orderId = batch.returnOrderId.toString();

    return (
      <SourceBadge
        kind="return"
        to={`/warehouse-orders/${orderId}/detail`}
        label={t("batches.fromReturnOrder", { id: orderId })}
        testId={testId}
        orderId={orderId}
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
  const number = (term ?? "").trim().replace(/^#/, "");
  const label = t("batches.fromRestock", { id });

  return (
    <SourceBadge
      kind="restock"
      to={`/inventories/restock/${id}`}
      // One span — the badge spaces its children apart, and a marked piece would drift off its word.
      label={
        <Span>
          {isFoundIn(id, number) ? <SearchMark text={label} term={number} /> : label}
          {isFoundIn(batch.receiptNo, term) && (
            <>
              {" · "}
              <SearchMark text={batch.receiptNo} term={term} />
            </>
          )}
        </Span>
      }
      testId={testId}
    />
  );
}

/**
 * WHERE A BATCH CAME FROM, AS A TABLE'S CELL — the record's name, which opens it, over what kind it is:
 *
 *   Restok #503        Order #106        —            ← a return no order names yet
 *   (🚚 Restok)        (↶ Retur)         (↶ Retur)
 *
 * `<testId>` is the name, `<testId>-kind` the badge, `<testId>-resi` the resi while the search found the row by it.
 */
export function BatchSourceCell({ batch, testId, term }: { batch: StockBatch; testId: string; term?: string }) {
  const { t } = useTranslation();
  const isReturn = batch.origin === BatchOrigin.RETURN;
  const recordId = isReturn ? batch.returnOrderId : batch.deliveryId;
  const nothing = (
    <Text as="span" color="fg.muted" data-testid={testId}>
      —
    </Text>
  );

  // From anything else with no restock number (a transfer in, a count) — nothing to open and no kind to say.
  if (!isReturn && recordId === 0n) return nothing;

  const id = recordId.toString();
  // The search reads a restock's number, never an order's.
  const number = isReturn ? "" : (term ?? "").trim().replace(/^#/, "");
  const label = t(isReturn ? "batches.sourceOrder" : "batches.fromRestock", { id });

  return (
    <Stack gap="1" align="start" minW="0">
      {recordId === 0n ? (
        nothing
      ) : (
        <SourceLink
          to={isReturn ? `/warehouse-orders/${id}/detail` : `/inventories/restock/${id}`}
          label={<Span>{isFoundIn(id, number) ? <SearchMark text={label} term={number} /> : label}</Span>}
          testId={testId}
          orderId={isReturn ? id : undefined}
        />
      )}
      <HStack gap="1.5" minW="0">
        <SourceBadge
          kind={isReturn ? "return" : "restock"}
          label={t(isReturn ? "batches.fromReturn" : "batches.sourceRestock")}
          testId={`${testId}-kind`}
        />
        {isFoundIn(batch.receiptNo, term) && (
          <Span fontFamily="mono" fontSize="xs" truncate maxW="10rem" title={batch.receiptNo} data-testid={`${testId}-resi`}>
            <SearchMark text={batch.receiptNo} term={term} />
          </Span>
        )}
      </HStack>
    </Stack>
  );
}

/**
 * WHERE A BATCH CAME FROM, UNDER ITS PAGE'S TITLE — where the other detail pages have their order id and resi
 * (a-detail-shows-its-references-as-pills), in the same outlined pill. It opens the record, so it ends in a chevron:
 *
 *   (🚚 Restok #503 ›)      (↶ Retur · order #106 ›)      (↶ Retur)   ← a return no order names yet opens nothing
 *
 * Nothing for a batch neither a restock nor a return brought (a transfer in, a found unit).
 */
export function BatchSourcePill({ batch, testId }: { batch: StockBatch; testId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const phone = useIsMobile();
  const isReturn = batch.origin === BatchOrigin.RETURN;
  const recordId = isReturn ? batch.returnOrderId : batch.deliveryId;
  if (!isReturn && recordId === 0n) return null;

  const id = recordId.toString();
  const { color, icon } = KIND[isReturn ? "return" : "restock"];
  const look = {
    colorPalette: color,
    alignSelf: "flex-start",
    h: phone ? "9" : "7",
    px: phone ? "3" : "2.5",
    gap: phone ? "2" : "1.5",
    rounded: "full",
    borderWidth: "1px",
    borderColor: "colorPalette.emphasized",
    color: "colorPalette.fg",
    fontSize: phone ? "md" : "sm",
    fontWeight: "normal",
    "data-testid": testId,
    "data-kind": isReturn ? "return" : "restock",
  } as const;
  const iconSize = phone ? "4" : "3.5";

  if (recordId === 0n) {
    return (
      <Flex {...look} align="center">
        <Icon as={icon} boxSize={iconSize} />
        {t("batches.fromReturn")}
      </Flex>
    );
  }

  return (
    <Button
      {...look}
      variant="outline"
      data-order-id={isReturn ? id : undefined}
      onClick={() =>
        navigate(isReturn ? `/warehouse-orders/${id}/detail` : `/inventories/restock/${id}`, { state: fromHere(location) })
      }
    >
      <Icon as={icon} boxSize={iconSize} />
      {t(isReturn ? "batches.fromReturnOrder" : "batches.fromRestock", { id })}
      <Icon as={ChevronRight} boxSize={iconSize} me="-1" />
    </Button>
  );
}

type SourceKind = "restock" | "return";

// The ONE colour and icon per kind.
const KIND: Record<SourceKind, { color: string; icon: LucideIcon }> = {
  restock: { color: "blue", icon: Truck },
  return: { color: "purple", icon: Undo2 },
};

/** The way to a batch's record — it carries where it was opened (so Back returns here) and stops the row under it. */
function useOpens() {
  const navigate = useNavigate();
  const location = useLocation();

  return (to: string) => (e: MouseEvent) => {
    e.stopPropagation();
    navigate(to, { state: fromHere(location) });
  };
}

// The badge itself — a button when it opens something, its tone a step stronger under the pointer.
function SourceBadge({
  kind,
  label,
  testId,
  orderId,
  to,
}: {
  kind: SourceKind;
  label: ReactNode;
  testId?: string;
  orderId?: string;
  to?: string;
}) {
  const opens = useOpens();
  const { color, icon } = KIND[kind];

  return (
    <Badge
      as={to ? "button" : undefined}
      colorPalette={color}
      whiteSpace="nowrap"
      cursor={to ? "pointer" : undefined}
      _hover={to ? { bg: "colorPalette.muted" } : undefined}
      onClick={to ? opens(to) : undefined}
      data-testid={testId}
      data-kind={kind}
      data-order-id={orderId}
    >
      <Icon as={icon} boxSize="3" />
      {label}
    </Badge>
  );
}

// The record's name — the row's own ink with a dotted line under it, as the lists' other words that open something.
function SourceLink({ to, label, testId, orderId }: { to: string; label: ReactNode; testId?: string; orderId?: string }) {
  const opens = useOpens();

  return (
    <Link
      color="inherit"
      whiteSpace="nowrap"
      textDecoration="underline dotted"
      textUnderlineOffset="3px"
      _hover={{ color: "brand.fg", textDecoration: "underline" }}
      onClick={opens(to)}
      data-testid={testId}
      data-order-id={orderId}
    >
      {label}
    </Link>
  );
}
