import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Link } from "@chakra-ui/react";

import { fromHere } from "../../lib/cameFrom";

/** The record a stock movement came from: the restock that brought it, the order that took it, the transfer that moved it. */
export interface MovementRecord {
  kind: "restock" | "order" | "transfer";
  id: bigint;
}

const LABEL_KEY = {
  restock: "inventory.movement.record.restock",
  order: "inventory.movement.record.order",
  transfer: "inventory.movement.record.transfer",
} as const;

/** A record's page — an order has one for the warehouse and one for the selling team; the others pick theirs by the team. */
export function recordPath({ kind, id }: MovementRecord, selling: boolean): string {
  if (kind === "restock") return `/inventories/restock/${id}`;
  if (kind === "transfer") return `/inventories/transfer/${id}`;
  return selling ? `/orders/${id}` : `/warehouse-orders/${id}/detail`;
}

/** The way to a record — it carries where it was opened (so Back returns here) and stops the row under it. */
export function useOpensRecord() {
  const navigate = useNavigate();
  const location = useLocation();

  return (to: string) => (e: MouseEvent) => {
    e.stopPropagation();
    navigate(to, { state: fromHere(location) });
  };
}

/** A record's name, which opens it — the row's own ink with a dotted line under it, as the lists' other words that open. */
export function RecordLink({ to, label, testId, orderId }: { to: string; label: ReactNode; testId?: string; orderId?: string }) {
  const opens = useOpensRecord();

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

/** *Restok #503*, *Order #106*, *Transfer #7* — a movement's record, by name. */
export function MovementRecordLink({ record, selling, testId }: { record: MovementRecord; selling: boolean; testId: string }) {
  const { t } = useTranslation();

  return (
    <RecordLink
      to={recordPath(record, selling)}
      label={t(LABEL_KEY[record.kind], { id: record.id.toString() })}
      testId={testId}
      orderId={record.kind === "order" ? record.id.toString() : undefined}
    />
  );
}
