import type { ReactNode } from "react";
import { useEffect } from "react";
import type { Decorator } from "@storybook/react-vite";
import { useQueryClient } from "@tanstack/react-query";

import type { MovementRecord } from "../src/features/inventory/RecordLink";
import { MovementKind } from "../src/gen/warehouse/inventory/v1/inventory_pb";

// A HISTORY WHOSE ROWS NAME THEIR RECORDS, AHEAD OF THE SERVER — no history read sends a movement's restock, order or
// transfer yet (the pages' pending `record`), so nothing the stub answers can carry one. This writes them onto the read's
// own answer, for the stories that show what the rows look like the day it does: a story takes `withHistoryRecords`.

interface Row {
  kind: MovementKind;
  record?: MovementRecord;
}

function recordOf(kind: MovementKind, restockId: bigint): MovementRecord | undefined {
  switch (kind) {
    case MovementKind.RECEIVE:
      return { kind: "restock", id: restockId };
    case MovementKind.PICK:
    case MovementKind.CANCEL:
    case MovementKind.RETURN:
      return { kind: "order", id: 106n };
    case MovementKind.TRANSFER_IN:
    case MovementKind.TRANSFER_OUT:
      return { kind: "transfer", id: 27n };
    default:
      return undefined;
  }
}

interface Options<R extends Row> {
  /** Draws these rows instead of the read's own, made from its first. */
  rows?: (like: R) => R[];
  /** The restock a received row names. */
  restockId?: bigint;
}

function HistoryRecords<R extends Row>({ children, rows, restockId = 503n }: Options<R> & { children: ReactNode }) {
  const client = useQueryClient();

  useEffect(
    () =>
      client.getQueryCache().subscribe(({ query }) => {
        const read = query.state.data as { movements?: R[] } | undefined;
        const movements = read?.movements;
        if (!movements?.length || movements.some((m) => m.record)) return;

        const shown = rows ? rows(movements[0]) : movements;
        client.setQueryData(query.queryKey, {
          ...read,
          movements: shown.map((m) => ({ ...m, record: recordOf(m.kind, restockId) })),
          ...("totalItems" in read! ? { totalItems: shown.length } : {}),
        });
      }),
    [client, rows, restockId],
  );

  return children;
}

export function withHistoryRecords<R extends Row>(options: Options<R> = {}): Decorator {
  return (Story) => (
    <HistoryRecords {...options}>
      <Story />
    </HistoryRecords>
  );
}
