import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { OrderDraftByExternalRefsResponseSchema } from "../../../gen/warehouse/selling/v1/order_draft_pb";
import { OrderByExternalRefsResponseSchema, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { markNumbers, marksOf } from "./marks";

// THE SIDE PANEL'S MARKS (the-panel-marks-what-is-already-in-our-system) — the rule over the two reads' answers, in
// Node. MADE-UP numbers and ids.

interface Order {
  ref: string;
  id: bigint;
  status: OrderStatus;
  at: bigint;
}

interface Draft {
  ref: string;
  id: bigint;
  at: bigint;
  /** The draft's label file (the ref item's `receipt`, selling `00062`); absent = the server sent no message. */
  receipt?: { documentId: string; filename: string; mimeType: string };
  /** Whose draft it is (the ref item's `author_user_id`); 7 when left out. */
  author?: bigint;
}

/** No label file — what a draft without one carries. */
const NO_FILE = { documentId: "", filename: "", mimeType: "" };

/** OrderByExternalRefs' answer as the handler shapes it: keyed by ref, one list item, keyed by order id. */
function ordersAnswer(...orders: Order[]) {
  const items: Record<string, { items: { d: { case: "orderRef"; value: { mapData: Record<string, object> } } }[] }> = {};

  for (const o of orders) {
    const list = (items[o.ref] ??= { items: [{ d: { case: "orderRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[o.id.toString()] = { orderId: o.id, shopId: 31n, status: o.status, createdAtUnix: o.at };
  }

  return create(OrderByExternalRefsResponseSchema, { items });
}

/** OrderDraftByExternalRefs' answer, the same shape. */
function draftsAnswer(...drafts: Draft[]) {
  const items: Record<string, { items: { d: { case: "draftRef"; value: { mapData: Record<string, object> } } }[] }> = {};

  for (const d of drafts) {
    const list = (items[d.ref] ??= { items: [{ d: { case: "draftRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[d.id.toString()] = {
      draftId: d.id,
      shopId: 0n,
      authorUserId: d.author ?? 7n,
      createdAtUnix: d.at,
      ...(d.receipt !== undefined ? { receipt: d.receipt } : {}),
    };
  }

  return create(OrderDraftByExternalRefsResponseSchema, { items });
}

describe("marksOf — where each Shopee order stands in our system", () => {
  it("an order → its status (count 1); a draft → Draft; neither → no mark", () => {
    const marks = marksOf(
      ["SN-A", "SN-B", "SN-C"],
      ordersAnswer({ ref: "SN-A", id: 101n, status: OrderStatus.SHIPPING, at: 1_000n }),
      draftsAnswer({ ref: "SN-B", id: 201n, at: 1_000n }),
    );

    expect(marks).toEqual({
      "SN-A": { order: { id: 101n, status: OrderStatus.SHIPPING, count: 1 } },
      "SN-B": { draft: { id: 201n, receipt: NO_FILE, authorUserId: 7n } },
    });
    expect("SN-C" in marks).toBe(false);
  });

  it("an order WINS over a draft on the same number", () => {
    const marks = marksOf(
      ["SN-A"],
      ordersAnswer({ ref: "SN-A", id: 101n, status: OrderStatus.PENDING, at: 1_000n }),
      draftsAnswer({ ref: "SN-A", id: 201n, at: 9_000n }),
    );

    expect(marks["SN-A"]).toEqual({ order: { id: 101n, status: OrderStatus.PENDING, count: 1 } });
  });

  it("several orders → the NEWEST by created_at_unix, and how many — whatever the ids' order", () => {
    const marks = marksOf(
      ["SN-A"],
      ordersAnswer(
        { ref: "SN-A", id: 300n, status: OrderStatus.CANCEL, at: 1_000n },
        { ref: "SN-A", id: 120n, status: OrderStatus.PACKED, at: 5_000n },
        { ref: "SN-A", id: 250n, status: OrderStatus.PROCESSED, at: 2_000n },
      ),
      draftsAnswer(),
    );

    expect(marks["SN-A"]).toEqual({ order: { id: 120n, status: OrderStatus.PACKED, count: 3 } });
  });

  it("two orders typed in the same second → the higher id", () => {
    const marks = marksOf(
      ["SN-A"],
      ordersAnswer(
        { ref: "SN-A", id: 140n, status: OrderStatus.COMPLETED, at: 7_000n },
        { ref: "SN-A", id: 141n, status: OrderStatus.CANCEL, at: 7_000n },
      ),
      draftsAnswer(),
    );

    expect(marks["SN-A"]).toEqual({ order: { id: 141n, status: OrderStatus.CANCEL, count: 2 } });
  });

  it("several drafts (two apps pushed it) → the newest draft", () => {
    const marks = marksOf(
      ["SN-B"],
      ordersAnswer(),
      draftsAnswer({ ref: "SN-B", id: 260n, at: 1_000n }, { ref: "SN-B", id: 205n, at: 4_000n }),
    );

    expect(marks["SN-B"]).toEqual({ draft: { id: 205n, receipt: NO_FILE, authorUserId: 7n } });
  });

  it("a draft carries its label file — the newest draft's (the-panel-uploads-the-label-file)", () => {
    const file = { documentId: "doc-77", filename: "label.pdf", mimeType: "application/pdf" };
    const marks = marksOf(
      ["SN-B"],
      ordersAnswer(),
      draftsAnswer(
        { ref: "SN-B", id: 260n, at: 1_000n, receipt: { documentId: "doc-old", filename: "old.pdf", mimeType: "application/pdf" } },
        { ref: "SN-B", id: 205n, at: 4_000n, receipt: file },
      ),
    );

    expect(marks["SN-B"]).toEqual({ draft: { id: 205n, receipt: file, authorUserId: 7n } });
  });

  it("an empty document id is no file — its two labels go with it; no receipt message at all is none too", () => {
    const marks = marksOf(
      ["SN-B", "SN-C"],
      ordersAnswer(),
      draftsAnswer(
        { ref: "SN-B", id: 205n, at: 4_000n, receipt: { documentId: "", filename: "stale.pdf", mimeType: "application/pdf" } },
        { ref: "SN-C", id: 206n, at: 4_000n },
      ),
    );

    expect(marks["SN-B"]).toEqual({ draft: { id: 205n, receipt: NO_FILE, authorUserId: 7n } });
    expect(marks["SN-C"]).toEqual({ draft: { id: 206n, receipt: NO_FILE, authorUserId: 7n } });
  });

  it("a draft carries its AUTHOR — the newest draft's (the-panel-fills-in-the-buyer-by-hand: only one's own draft is written at once)", () => {
    const marks = marksOf(
      ["SN-B"],
      ordersAnswer(),
      draftsAnswer({ ref: "SN-B", id: 260n, at: 1_000n, author: 61n }, { ref: "SN-B", id: 205n, at: 4_000n, author: 62n }),
    );

    expect(marks["SN-B"]).toEqual({ draft: { id: 205n, receipt: NO_FILE, authorUserId: 62n } });
  });

  it("only the asked numbers are marked — an answer under another key is ignored", () => {
    const marks = marksOf(
      ["SN-A"],
      ordersAnswer({ ref: "SN-Z", id: 101n, status: OrderStatus.PENDING, at: 1n }),
      draftsAnswer({ ref: "SN-Y", id: 201n, at: 1n }),
    );

    expect(marks).toEqual({});
  });
});

describe("markNumbers — what the read asks", () => {
  it("each number once, sorted, none empty — so the rows' order is one read", () => {
    expect(markNumbers(["SN-C", "SN-A", "", "SN-C", "SN-B"])).toEqual(["SN-A", "SN-B", "SN-C"]);
    expect(markNumbers(["SN-B", "SN-A"])).toEqual(markNumbers(["SN-A", "SN-B"]));
    expect(markNumbers([""])).toEqual([]);
  });
});
