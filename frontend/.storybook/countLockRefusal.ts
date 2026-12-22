import { Code, type ConnectError } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";

import { users } from "./fixtures";
import { opnameSessionFixtures } from "./opnameFixtures";
import { inventoryRefusal } from "./refusalStub";

// A STOCK COUNT'S HOLD, REFUSED AS inventory_service REFUSES IT (a-lock-stops-sales-and-cancels-too): a write that would
// move units a count holds is refused `stock_on_opname`, naming the count, who started it and when — the server reads
// them from the open count's session (inventory_ledgers.CountLock), so the stubs read them from the count's fixture
// (opnameFixtures: its createdById and createdAtUnix; the starter's name from the users fixture, as the interceptor
// CountRefusalNames fills it).

/** Who holds the units: the count, its starter (the name as read — "" when unread) and when it started. */
export interface CountHold {
  sessionId: bigint;
  startedById: bigint;
  startedBy: string;
  startedAt: Date;
}

/** Count #sessionId's hold, as the server reads it from the session. */
export function countHoldOf(sessionId: bigint): CountHold {
  const session = opnameSessionFixtures.find((s) => s.id === sessionId);
  const startedById = session?.createdById ?? 0n;

  return {
    sessionId,
    startedById,
    startedBy: users.find((u) => u.id === startedById)?.name ?? "",
    startedAt: new Date(Number(session?.createdAtUnix ?? 0n) * 1000),
  };
}

/** The warehouse's clock, as the server's refusal words it (Go "2006-01-02 15:04 MST" in WIB). */
function wib(at: Date): string {
  const d = new Date(at.getTime() + 7 * 60 * 60 * 1000);
  const two = (n: number) => String(n).padStart(2, "0");

  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} WIB`;
}

/** inventory_ledgers.CountedError's refusal — `product` on `rackCode` is held by the count `hold` names. */
export function stockOnOpnameRefusal(product: { id: bigint; name: string }, rackCode: string, hold: CountHold): ConnectError {
  const by = hold.startedBy !== "" ? hold.startedBy : `user #${hold.startedById}`;

  return inventoryRefusal(
    `product ${product.id} on rack ${rackCode} is being counted — count #${hold.sessionId}, started by ${by} at ${wib(hold.startedAt)}; ` +
      "it is released when the count is finalized or cancelled",
    Code.FailedPrecondition,
    {
      case: "stockOnOpname",
      value: {
        productId: product.id,
        productName: product.name,
        rackCode,
        countingSessionId: hold.sessionId,
        startedBy: hold.startedBy,
        startedById: hold.startedById,
        startedAt: timestampFromDate(hold.startedAt),
      },
    },
  );
}
