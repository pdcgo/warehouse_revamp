import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { ORDER_STATUSES } from "../../components/badges/OrderStatusBadge";
import type { OrderStatusId } from "../../components/badges/OrderStatusBadge";

// THE ORDER'S STATUSES, AS THE SELLER'S SCREENS READ THEM — one stage per status (one-tab-per-status).
//
// This file used to be a bridge: the owner's eight decided statuses folded onto a contract that still
// carried the old six, with a colour table of its own because the badge could not key on statuses the
// enum lacked. The enum now carries them all (00015, 00066), so a stage IS a status: its name and colour are
// `OrderStatusBadge`'s, and nothing here can disagree with the badge in the row.

export type OrderStageId = OrderStatusId;

export interface OrderStage {
  id: OrderStageId;
  /** The one proto status this stage is. */
  status: OrderStatus;
  /** The same status as a list — what the census helpers sum over. */
  statuses: OrderStatus[];
  /** The badge's hue (categorical): a stage looks exactly like its status's badge. */
  color: string;
}

export const ORDER_STAGES: OrderStage[] = ORDER_STATUSES.map((meta) => ({
  id: meta.id,
  status: meta.status,
  statuses: [meta.status],
  color: meta.color,
}));

/** The "no status filter" tab. Not a stage — it is the absence of one. */
export const ALL_STAGE = "all";

/** The PROSES GUDANG tab: every order the warehouse is working on. Not a stage — it is the five stages under it. */
export const WAREHOUSE_GROUP = "warehouse";

// What is under it: the steps the warehouse's own order list has, in its order — Perlu konfirmasi, Pengambilan,
// Pengemasan, Selesai dikemas, Sudah diserahkan. Its Dibatalkan is not one: that is a tab of the seller's own.
const WAREHOUSE_STAGE_IDS: OrderStageId[] = ["pending", "processed", "picked", "packed", "shipping"];

export const WAREHOUSE_STAGES: OrderStage[] = ORDER_STAGES.filter((stage) => WAREHOUSE_STAGE_IDS.includes(stage.id));

const inWarehouse = (id: string) => WAREHOUSE_STAGES.some((stage) => stage.id === id);

/** The seller's tabs, in the status diagram's order: a stage each, the warehouse's five in one. */
export const SELLER_TABS: string[] = ORDER_STAGES.flatMap((stage) =>
  stage.id === WAREHOUSE_STAGES[0].id ? [WAREHOUSE_GROUP] : inWarehouse(stage.id) ? [] : [stage.id],
);

/** The tab a pick lights: itself, or Proses Gudang for a stage under it. */
export function sellerTabOf(id: string): string {
  return inWarehouse(id) ? WAREHOUSE_GROUP : id;
}

export function orderStage(id: string): OrderStage | undefined {
  return ORDER_STAGES.find((stage) => stage.id === id);
}

/** Which stage an order's proto status is. */
export function stageOfStatus(status: OrderStatus): OrderStage | undefined {
  return ORDER_STAGES.find((stage) => stage.status === status);
}
