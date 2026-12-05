import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { spyOn } from "storybook/test";

import { orderClient, orderDraftClient } from "../../../../api/clients";
import { OrderDraftByExternalRefsResponseSchema } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import type { OrderDraftByExternalRefsRequest } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import { OrderByExternalRefsResponseSchema } from "../../../../gen/warehouse/selling/v1/order_pb";
import type { OrderByExternalRefsRequest, OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";

// "OUR SYSTEM" FOR THE MARK STORIES (the-panel-marks-what-is-already-in-our-system) — a story-side fake of the two reads
// behind every mark, OrderService.OrderByExternalRefs and OrderDraftService.OrderDraftByExternalRefs, on the app's own
// clients, answering as the handlers do: the team's orders on the numbers in every status, the team's drafts on them in
// EVERY shop when none is asked (never a `manual` one). Shared by the Marks stories and the Send-follows-the-mark
// stories, which read the same mark. MADE-UP orders, drafts and numbers only.

export const AT = 1_764_800_000n; // a made-up moment; each order and draft is dated from it

export interface SystemOrder {
  ref: string;
  id: bigint;
  status: OrderStatus;
  at: bigint;
  teamId?: bigint;
}

export interface SystemDraft {
  ref: string;
  id: bigint;
  at: bigint;
  shopId: bigint;
  teamId?: bigint;
  source?: string;
}

/** What "our system" holds for a story, the reads it was asked, a gate holding their answers, and whether they fail. */
export const system = {
  orders: [] as SystemOrder[],
  drafts: [] as SystemDraft[],
  orderAsks: [] as { teamId: bigint; refs: string[] }[],
  draftAsks: [] as { teamId: bigint; shopId: bigint | undefined; refs: string[] }[],
  gate: undefined as Promise<void> | undefined,
  /** Both reads refuse (the server or the network failing) once the gate lets them through. */
  failing: false,
  /** Lets the held answers through. */
  release: () => {},
};

type MapItems = Record<string, { items: { d: { case: string; value: { mapData: Record<string, object> } } }[] }>;

/** OrderByExternalRefs as order_by_external_refs.go answers: the team's orders on the refs, any status, any shop. */
async function answerOrders(req: OrderByExternalRefsRequest) {
  const refs = req.filter?.refs ?? [];
  system.orderAsks.push({ teamId: req.teamId, refs: [...refs] });
  await system.gate;
  if (system.failing) throw new ConnectError("the order service did not answer", Code.Unavailable);

  const items: MapItems = {};
  for (const o of system.orders) {
    if ((o.teamId ?? 12n) !== req.teamId || !refs.includes(o.ref)) continue;
    const list = (items[o.ref] ??= { items: [{ d: { case: "orderRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[o.id.toString()] = { orderId: o.id, shopId: 21n, status: o.status, createdAtUnix: o.at };
  }

  return create(OrderByExternalRefsResponseSchema, { items } as never);
}

/** OrderDraftByExternalRefs as order_draft_by_external_refs.go answers: the team's drafts on the refs, in the asked shop
 *  — in EVERY shop when none is asked — never a `manual` one. */
async function answerDrafts(req: OrderDraftByExternalRefsRequest) {
  const refs = req.filter?.refs ?? [];
  const shopId = req.filter?.shopId;
  system.draftAsks.push({ teamId: req.teamId, shopId, refs: [...refs] });
  await system.gate;
  if (system.failing) throw new ConnectError("the order service did not answer", Code.Unavailable);

  const items: MapItems = {};
  for (const d of system.drafts) {
    if ((d.teamId ?? 12n) !== req.teamId || !refs.includes(d.ref) || d.source === "manual") continue;
    if (shopId !== undefined && shopId > 0n && d.shopId !== shopId) continue;
    const list = (items[d.ref] ??= { items: [{ d: { case: "draftRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[d.id.toString()] = { draftId: d.id, shopId: d.shopId, authorUserId: 7n, createdAtUnix: d.at };
  }

  return create(OrderDraftByExternalRefsResponseSchema, { items } as never);
}

/** A `beforeEach`: our system holds these, the reads answer through the fake, nothing held. */
export function holding(orders: SystemOrder[], drafts: SystemDraft[]) {
  return () => {
    system.orders = [...orders];
    system.drafts = [...drafts];
    system.orderAsks = [];
    system.draftAsks = [];
    system.gate = undefined;
    system.release = () => {};
    system.failing = false;

    const o = spyOn(orderClient, "orderByExternalRefs").mockImplementation(((req: OrderByExternalRefsRequest) =>
      answerOrders(req)) as never);
    const d = spyOn(orderDraftClient, "orderDraftByExternalRefs").mockImplementation(((req: OrderDraftByExternalRefsRequest) =>
      answerDrafts(req)) as never);

    return () => {
      o.mockRestore();
      d.mockRestore();
    };
  };
}
